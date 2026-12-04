package cn.tdharness.mobile

// company-phone-bind-v1: the companies on this phone, the one in front, and binding another by its code (the iPhone's
// Companies.swift). One company bound: the app is as it was. Several: the one in front shows its mark and name at the
// top and can be switched; switching ends the chat watch, a call, the chat, the pages and the relay of the one before
// first, then signs in to the other with its own remembered sign-in. The cells, their checks and storage: Cells.kt.

import android.content.Context
import android.content.SharedPreferences
import android.graphics.BitmapFactory
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import kotlinx.coroutines.launch
import java.io.File

/** SharedPreferences as the cells' plain storage. Written at once (commit): the upgrade moves a sign-in between files. */
class PrefsKV(private val p: SharedPreferences) : KV {
    override fun get(key: String): String? = p.all[key]?.toString()
    override fun put(key: String, value: String) { p.edit().putString(key, value).commit() }
    override fun remove(key: String) { p.edit().remove(key).commit() }
    override fun keys(): Set<String> = p.all.keys.toSet()
}

object Companies {
    var cells by mutableStateOf<List<CompanySite>>(emptyList())
        private set
    /** The company in front (null: none bound yet). */
    var active by mutableStateOf<CompanySite?>(null)
        private set
    /** A bind link from outside (the download page on this phone, another app): asked about first. */
    var incoming by mutableStateOf<String?>(null)
    var switching by mutableStateOf(false)
        private set
    /** A tapped notification of another company: opened once that company is in front. */
    var pendingTopic: String? = null
    var pendingSession: String? = null

    private lateinit var book: CellBook
    lateinit var kv: KV
        private set
    private lateinit var app: Context

    /** Without web profiles, the one web storage belongs to this cell (it is wiped before another's pages load). */
    var webOwner: String
        get() = kv.get("web.owner") ?: ""
        set(v) { kv.put("web.owner", v) }

    fun init(ctx: Context) {
        app = ctx.applicationContext
        kv = PrefsKV(ctx.getSharedPreferences("cells", Context.MODE_PRIVATE))
        book = CellBook(File(ctx.filesDir, "cells.json"))
        val bundled = runCatching { ctx.assets.open("site.json").bufferedReader().use { it.readText() } }.getOrNull()
        book.adoptBundled(bundled, PrefsKV(ctx.getSharedPreferences("tdh", Context.MODE_PRIVATE)),
            PrefsKV(ctx.getSharedPreferences("chat", Context.MODE_PRIVATE)), kv)
        // The one-company app's web storage was its company's.
        if (kv.get("web.owner") == null) webOwner = book.cells.firstOrNull { it.legacy }?.id ?: ""
        cells = book.cells
        active = book.current
        Session.use(active, kv)
    }

    fun store(s: CompanySite) = CellStore(s.id, kv)

    /** What the company in front has running ends first: the watch, a call, the chat, the relay; then its pages. */
    private suspend fun leaveFront() {
        ChatWatch.stop(app)
        Calls.stop()
        Chat.stop()
        Chat.needsAvatar = false
        Relay.stop()
        Session.leave()
    }

    private suspend fun front(s: CompanySite?) {
        active = s
        Session.use(s, kv)
        Desk.reset()
        if (s != null) {
            Session.resume()
            // The person of that company signs in; the main screen opens what a tapped notification was about.
        }
    }

    suspend fun switchTo(id: String) {
        if (switching || id == active?.id) return
        val s = book.cell(id) ?: return
        switching = true
        try {
            leaveFront()
            book.activate(id)
            front(s)
        } finally {
            switching = false
        }
    }

    /** A company bound (or bound again: its sign-in kept, its name, addresses and mark brought up to date), then in front. */
    suspend fun bind(site: CompanySite) {
        val before = book.cell(site.id)
        book.put(site)
        cells = book.cells
        val now = book.cell(site.id) ?: return
        if (active?.id == site.id) {
            if (before != now) { leaveFront(); front(now) }
            return
        }
        switchTo(site.id)
    }

    /** A company taken off this phone: its server forgets this phone's sign-in, everything of it here is wiped. */
    suspend fun remove(id: String) {
        val s = book.cell(id) ?: return
        val wasFront = active?.id == id
        if (wasFront) signOutAll(app) else Session.forgetRemote(s, kv)
        book.remove(id, kv)
        Link.drop(id)
        WebCells.drop(s)
        cells = book.cells
        if (wasFront) {
            val next = book.current
            if (next != null) book.activate(next.id)
            front(next)
        }
    }
}

/**
 * Each company's web views in its own storage: a WebView profile per cell where the phone's WebView has them
 * (MULTI_PROFILE; the installer's company keeps the default one), else the one storage is wiped before another
 * company's pages load (its cookies, local storage, caches), so a page never reads what another company's left.
 */
object WebCells {
    private val multi: Boolean get() = runCatching { WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) }.getOrDefault(false)

    private fun name(s: CompanySite?): String = if (s == null || s.legacy) androidx.webkit.Profile.DEFAULT_PROFILE_NAME else "c-" + s.id

    private var wiped = false

    /** Before the company in front's web views are made. */
    fun ready(s: CompanySite?) {
        if (multi) { ProfileStore.getInstance().getOrCreateProfile(name(s)); return }
        val me = s?.id ?: ""
        if (Companies.webOwner != me) {
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
            Companies.webOwner = me
            wiped = true
        }
    }

    /** A new web view of the company in front, in that company's storage. */
    fun attach(w: WebView, s: CompanySite?) {
        if (multi) WebViewCompat.setProfile(w, name(s))
        else if (wiped) w.clearCache(true)
    }

    fun cookies(w: WebView?): CookieManager =
        if (multi && w != null) runCatching { WebViewCompat.getProfile(w).cookieManager }.getOrDefault(CookieManager.getInstance())
        else CookieManager.getInstance()

    fun drop(s: CompanySite) {
        if (multi && !s.legacy) runCatching { ProfileStore.getInstance().deleteProfile(name(s)) }
        if (!multi && Companies.webOwner == s.id) {
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
            Companies.webOwner = ""
        }
    }
}

// ---- showing which company ----------------------------------------------------------------------------------------

@Composable
fun CompanyMark(site: CompanySite, size: Dp = 22.dp) {
    val p = LocalPalette.current
    val img = remember(site.logo) { site.logoBytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() } }
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.28f)).background(p.paper).border(0.5.dp, p.ink.copy(alpha = 0.12f), RoundedCornerShape(size * 0.28f)),
        contentAlignment = Alignment.Center) {
        if (img != null) Image(img, null, Modifier.padding(size * 0.12f).fillMaxSize())
        else Text(site.name.take(1), color = p.ink, fontSize = (size.value * 0.5f).sp, fontWeight = FontWeight.SemiBold)
    }
}

/** The company in front, and the others to switch to (in the top bars when there are several; on sign-in always). */
@Composable
fun CompanyChip(always: Boolean = false, compact: Boolean = false) {
    val p = LocalPalette.current
    val a = Companies.active ?: return
    if (!always && Companies.cells.size < 2) return
    var open by remember { mutableStateOf(false) }
    var adding by remember { mutableStateOf(false) }
    Box {
        Row(Modifier.clip(RoundedCornerShape(16.dp)).clickable { open = true }.padding(horizontal = 6.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            CompanyMark(a, 24.dp)
            if (!compact) Text(a.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1,
                overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 130.dp))
            if (Companies.cells.size > 1) Text("▾", color = p.ink2, fontSize = 12.sp)
        }
        DropdownMenu(open, { open = false }) {
            Companies.cells.forEach { c ->
                DropdownMenuItem(text = { Text((if (c.id == a.id) "✓ " else "    ") + c.name) }, onClick = {
                    open = false
                    if (c.id != a.id) AppScope.launch { Companies.switchTo(c.id) }
                })
            }
            DropdownMenuItem(text = { Text("添加公司（扫码）") }, onClick = { open = false; adding = true })
        }
    }
    if (adding) FullScreen({ adding = false }) { BindScreen(first = false, close = { adding = false }) }
}

// ---- binding a company by its code --------------------------------------------------------------------------------

/** Reads a QR code with the camera (MainActivity: ZXing); the text read, or null. */
object Scan {
    var start: ((done: (String?) -> Unit) -> Unit)? = null
}

@Composable
fun BindScreen(first: Boolean, link: String? = null, close: () -> Unit = {}) {
    val p = LocalPalette.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var ticket by remember { mutableStateOf<BindTicket?>(null) }
    var asking by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf<CompanySite?>(null) }
    // Over the sign-in screen: its keyboard goes, so the buttons here are not under it.
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { focus.clearFocus(force = true); keyboard?.hide() }

    fun bind(t: BindTicket) {
        ticket = t
        busy = true
        message = ""
        scope.launch {
            try {
                val s = Bind.run(t)
                done = s
                AppScope.launch { Companies.bind(s) }
                if (!first) { kotlinx.coroutines.delay(900); close() }
            } catch (e: BindError) {
                message = e.message
            } catch (e: Exception) {
                message = "没绑上，请再试一次"
            } finally {
                busy = false
            }
        }
    }

    fun take(text: String?) {
        if (text == null || busy) return
        try { bind(BindTicket.parse(text)) } catch (e: BindError) { message = e.message }
    }

    LaunchedEffect(link) {
        if (link != null) try { ticket = BindTicket.parse(link); asking = true } catch (e: BindError) { message = e.message }
    }

    Box(Modifier.fillMaxSize()) {
        DeskBackground()
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(80.dp))
            LavaDots(96.dp, 48.dp)
            Spacer(Modifier.height(18.dp))
            Text(done?.let { "已绑定「${it.name}」" } ?: if (first) "绑定你的公司" else "添加公司", color = p.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Text(if (done == null) "在电脑上的 TDH 里点「我 → 绑定手机 App」，或打开公司的下载页，用这里扫那张二维码。手机会核对公司的证书，对不上就不绑。" else "用你在这家公司的手机号登录。",
                color = p.ink2, fontSize = 13.sp, textAlign = TextAlign.Center, lineHeight = 20.sp)
            ticket?.takeIf { done == null }?.let { t ->
                Spacer(Modifier.height(14.dp))
                Text("「${t.name.ifEmpty { t.host }}」", color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                Text(t.host, color = p.ink2, fontSize = 12.sp)
            }
            if (message.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text(message, color = p.red, fontSize = 13.sp, textAlign = TextAlign.Center)
            }
            Spacer(Modifier.weight(1f))
            when {
                done != null -> {}
                asking && ticket != null -> {
                    Capsule("绑定这家公司", Modifier.fillMaxWidth(), enabled = !busy) { asking = false; ticket?.let(::bind) }
                    Spacer(Modifier.height(12.dp))
                    Text(if (first) "不绑定" else "取消", color = p.ink2, fontSize = 14.sp,
                        modifier = Modifier.clickable { asking = false; ticket = null; if (!first) close() }.padding(8.dp))
                }
                else -> {
                    Capsule(if (busy) "正在核对…" else "扫码绑定公司", Modifier.fillMaxWidth(), enabled = !busy) {
                        message = ""
                        Scan.start?.invoke { text -> take(text) } ?: run { message = "这台手机打不开相机扫码，请用「粘贴绑定链接」" }
                    }
                    Spacer(Modifier.height(12.dp))
                    Text("粘贴绑定链接", color = p.accent, fontSize = 14.sp, modifier = Modifier.clickable {
                        val cm = ctx.getSystemService(android.content.ClipboardManager::class.java)
                        val s = cm?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text?.toString()
                        if (s.isNullOrBlank()) message = "剪贴板里没有绑定链接" else take(s)
                    }.padding(8.dp))
                    if (!first) Text("取消", color = p.ink2, fontSize = 14.sp, modifier = Modifier.clickable { close() }.padding(8.dp))
                }
            }
            Spacer(Modifier.height(28.dp))
        }
    }
}
