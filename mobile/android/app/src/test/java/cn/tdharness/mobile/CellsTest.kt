package cn.tdharness.mobile

// company-phone-bind-v1 proof, Android's side: Cells.kt on the JVM against scripts/phone-cells/servers.py (real TLS
// servers), the same checks as the iPhone's scripts/phone-cells/main.swift. scripts/prove-phone-cells.sh starts the
// servers and runs this with TDH_CELLS_READY; without it the test is skipped.

import com.google.zxing.BinaryBitmap
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import kotlinx.coroutines.runBlocking
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assume
import org.junit.Test
import java.io.File
import java.net.URL
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection

class CellsTest {
    private val out = StringBuilder()

    private fun check(ok: Boolean, what: String) {
        val line = (if (ok) "ok  android: " else "ANDROID_CELLS_FAIL ") + what
        println(line)
        out.append(line).append('\n')
        flush()
        if (!ok) throw AssertionError(what)
    }

    private fun flush() { System.getenv("TDH_CELLS_OUT")?.let { File(it).apply { parentFile?.mkdirs() }.writeText(out.toString()) } }

    private class Mem : KV {
        val d = HashMap<String, String>()
        override fun get(key: String) = d[key]
        override fun put(key: String, value: String) { d[key] = value }
        override fun remove(key: String) { d.remove(key) }
        override fun keys() = d.keys.toSet()
    }

    private inline fun <reified E : Throwable> fails(block: () -> Unit): E? = try { block(); null } catch (e: Throwable) { e as? E }

    @Test
    fun cells() {
        val readyPath = System.getenv("TDH_CELLS_READY")
        Assume.assumeTrue("TDH_CELLS_READY not set (scripts/prove-phone-cells.sh sets it)", !readyPath.isNullOrEmpty())
        System.getenv("TDH_CELLS_OUT")?.let { File(it).delete() }
        val ready = JSONObject(File(readyPath!!).readText())
        val port = ready.getJSONObject("port")
        val a = ready.getJSONObject("a")
        val b = ready.getJSONObject("b")
        val dir = ready.getString("dir")
        val linkA = a.getString("link")
        val linkB = b.getString("link")
        fun auth(name: String) = runCatching { File("$dir/$name.auth").readText() }.getOrDefault("")
        fun url(name: String, path: String = "") = "https://127.0.0.1:${port.getInt(name)}$path"
        fun forged(link: String, change: (JSONObject) -> Unit): String {
            val j = JSONObject(String(Base64.getUrlDecoder().decode(link.removePrefix(BindTicket.PREFIX))))
            change(j)
            return BindTicket.PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(j.toString().toByteArray())
        }

        // ---- the code ----
        val tA = BindTicket.parse(linkA)
        val tB = BindTicket.parse(linkB)
        check(tA.id == a.getString("cell") && tB.id == b.getString("cell"), "the cell id the phone computes is the server's")
        check(tA.host == tB.host && tA.id != tB.id, "two companies with the same host name are two cells (the root decides)")
        check(tA.ca == CellID.fingerprint(a.getString("ca")) && tA.moreCa.size == 1, "the code holds the roots' fingerprints")
        listOf("tdh://bind?d=%%%" to "not base64", "https://x/bind?d=e30" to "not our link",
            forged(linkA) { it.put("v", 2) } to "another version", forged(linkA) { it.put("ca", "12") } to "a short fingerprint",
            forged(linkA) { it.put("addresses", JSONArray(listOf("http://127.0.0.1:1"))) } to "plain http only",
            forged(linkA) { it.put("host", "Evil Host") } to "a host that is not a name").forEach { (bad, what) ->
            check(fails<BindError> { BindTicket.parse(bad) } != null, "a code refused: $what")
        }

        runBlocking {
            // ---- binding ----
            val siteA = Bind.run(tA)
            check(siteA.id == tA.id && siteA.name == "甲公司" && siteA.ca == a.getString("ca") && siteA.moreCa.size == 1,
                "A binds: its own roots, its name from its server")
            val siteB = Bind.run(tB)
            check(siteB.id == tB.id && siteB.name == "乙公司", "B binds")
            suspend fun bindFails(link: String): BindError.Kind? = try { Bind.run(BindTicket.parse(link)); null } catch (e: BindError) { e.kind }
            check(bindFails(forged(linkA) { it.put("addresses", JSONArray(listOf(url("evil")))) }) == BindError.Kind.NotChecked,
                "a code pointing at an impostor that names itself is refused (its certificate is not A's)")
            val viaRelay = Bind.run(BindTicket.parse(forged(linkA) { it.put("addresses", JSONArray(listOf(url("relay")))) }))
            check(viaRelay == siteA && viaRelay.addresses.none { it.contains(":${port.getInt("relay")}") },
                "through an impostor relaying A's answer, the phone binds the real A (none of the impostor's addresses)")
            check(bindFails(forged(linkA) { it.put("ca", tB.ca) }) == BindError.Kind.Fingerprint, "a code whose fingerprint is not the server's root is refused")
            check(bindFails(forged(linkA) { it.put("more_ca", JSONArray()) }) == BindError.Kind.Fingerprint, "a code with another set of entry roots is refused")
            check(bindFails(forged(linkA) { it.put("port", 9443) }) == BindError.Kind.HostMismatch, "a code whose port is not the server's is refused")

            // ---- each cell's requests only to its own server ----
            val la = Link(siteA)
            val lb = Link(siteB)
            val ra = la.call("POST", "/company/ext/chat/diag", JSONObject().put("x", 1), token = "token-of-a")
            check(ra.code == 200 && auth("a").contains("Bearer token-of-a"), "A's request with A's token reaches A")
            val rb = lb.call("POST", "/company/ext/chat/diag", JSONObject().put("x", 1), token = "token-of-b")
            check(rb.code == 200 && auth("b").contains("Bearer token-of-b"), "B's request with B's token reaches B")
            check(fails<Elsewhere> { runBlocking { la.url(url("b", "/company/ext/chat/diag")) } } != null, "A's link will not even build a request for B's address")
            check(fails<Elsewhere> { la.open(url("b", "/x"), 5000) } != null, "A's link refuses to open a connection to B's address")
            fun raw(l: Link, target: String, token: String): Boolean = try {
                val c = URL(target).openConnection() as HttpsURLConnection
                c.sslSocketFactory = l.ssl.socketFactory
                c.hostnameVerifier = l.names
                c.connectTimeout = 5000; c.readTimeout = 5000
                c.setRequestProperty("Authorization", "Bearer $token")
                c.responseCode; true
            } catch (e: Exception) { false }
            check(!raw(la, url("b", "/x"), "token-of-a"), "even past those checks, A's TLS check refuses B's server (same host name, other root)")
            check(!raw(la, url("wrong", "/x"), "token-of-a"), "A's root but another name: refused")
            check(raw(la, url("entry", "/company/login"), "token-of-a"), "A's cloud entry (A's entry root) is A's")
            check(!raw(lb, url("entry", "/company/login"), "token-of-b"), "B refuses A's entry")
            check(!raw(lb, url("a", "/company/login"), "token-of-b"), "B's TLS check refuses A's server")
            val opened = CountDownLatch(1)
            var wsOk = false
            lb.http.newWebSocket(Request.Builder().url("wss://127.0.0.1:${port.getInt("a")}/v0/channels").header("Authorization", "Bearer token-of-b").build(),
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) { wsOk = true; opened.countDown() }
                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) { opened.countDown() }
                })
            opened.await(10, TimeUnit.SECONDS)
            check(!wsOk, "B's WebSocket to A's server does not open")
            check(!auth("b").contains("token-of-a") && !auth("wrong").contains("token-of") && !auth("evil").contains("token-of")
                && !auth("relay").contains("token-of"), "no token of A ever reached B, an impostor or the wrong-name server")
            check(!auth("a").contains("token-of-b") && !auth("entry").contains("token-of-b"), "no token of B ever reached A or A's entry")
            val found = la.findServer()
            check(found == url("a") || found == url("entry"), "A finds its own server")
            check(la.url("https://${siteA.host}:8443/v0/file/s/x.jpg").let { la.owns(it) && it.endsWith("/v0/file/s/x.jpg") },
                "an absolute URL naming A's own host goes to A's address")

            // ---- what is kept, per cell ----
            val kv = Mem()
            val sa = CellStore(siteA.id, kv)
            val sb = CellStore(siteB.id, kv)
            sa.put("remember", "remember-a")
            val devA = sa.deviceId
            check(sb.get("remember") == null && sb.deviceId != devA, "B sees nothing of A's sign-in, and has its own device id")
            sb.put("remember", "remember-b")
            check(sa.get("remember") == "remember-a" && sb.get("remember") == "remember-b", "the same name holds each cell's own value")
            check(kv.keys().filter { it.startsWith(sa.prefix) }.intersect(kv.keys().filter { it.startsWith(sb.prefix) }.toSet()).isEmpty(),
                "the two cells' keys never overlap")
            sa.put("chat.hidden.usrMe", "{\"grpX\":3}")
            check(sb.get("chat.hidden.usrMe") == null, "A's saved chat state is not B's")
            check(sa.webProfile(false) != sb.webProfile(false), "each cell has its own web profile")
            val file = File("$dir/cells-android.json")
            val book = CellBook(file)
            book.put(siteA); book.put(siteB); book.activate(siteB.id)
            val again = CellBook(file)
            check(again.cells.map { it.id } == listOf(siteA.id, siteB.id) && again.current?.id == siteB.id, "the cells and the one in front survive a restart")
            sb.put("chat.roster.me", "true")
            again.remove(siteA.id, kv)
            check(sa.get("remember") == null && kv.keys().none { it.startsWith(sa.prefix) }, "removing A wipes everything of A")
            check(sb.get("remember") == "remember-b" && sb.get("chat.roster.me") == "true" && again.current?.id == siteB.id, "and nothing of B")

            // ---- the upgrade from the one-company app ----
            val siteJson = JSONObject().put("name", "TDH").put("host", "tdharness.local").put("port", 8443)
                .put("addresses", JSONArray(listOf("tdharness.local"))).put("ca", a.getString("ca")).toString()
            val oldTdh = Mem().apply { put("remember", "old-remember"); put("device_id", "old-device"); put("phone", "13800000000") }
            val oldChat = Mem().apply { put("hidden.usrMe", "{\"grpX\":2}") }
            val cellsKv = Mem()
            val up = CellBook(File("$dir/up-android.json"))
            val legacy = up.adoptBundled(siteJson, oldTdh, oldChat, cellsKv)
            val ls = CellStore(legacy?.id ?: "", cellsKv)
            check(legacy?.legacy == true && legacy.id == tA.id && up.current?.id == legacy.id, "upgrading: the installer's company becomes the first cell")
            check(ls.get("remember") == "old-remember" && ls.deviceId == "old-device" && ls.get("phone") == "13800000000" && oldTdh.d.isEmpty(),
                "its remembered sign-in, device id and phone number carry over (nobody signed out)")
            check(ls.get("chat.hidden.usrMe") != null && oldChat.d.isEmpty(), "its saved chat state moves into the cell")
            up.remove(legacy!!.id, cellsKv)
            check(up.adoptBundled(siteJson, oldTdh, oldChat, cellsKv) == null && up.cells.isEmpty(), "once only: a company removed does not come back")
            val fresh = CellBook(File("$dir/fresh-android.json"))
            check(fresh.adoptBundled(siteJson, Mem(), Mem(), Mem()) == null && fresh.cells.isEmpty(),
                "a fresh install of the shared app gets no company from the installer (it scans its own)")
        }

        // ---- the QR code the server draws decodes to its link ----
        val rows = ready.getJSONArray("qr")
        val n = rows.length(); val scale = 6; val border = 4; val side = (n + 2 * border) * scale
        val px = IntArray(side * side) { 0xFFFFFFFF.toInt() }
        for (y in 0 until n) {
            val row = rows.getString(y)
            for (x in row.indices) if (row[x] == '1') {
                for (dy in 0 until scale) for (dx in 0 until scale) px[((y + border) * scale + dy) * side + (x + border) * scale + dx] = 0xFF000000.toInt()
            }
        }
        val read = QRCodeReader().decode(BinaryBitmap(HybridBinarizer(RGBLuminanceSource(side, side, px)))).text
        check(read == linkA, "the server's QR code reads back as its link (ZXing)")
        out.append("ANDROID_CELLS_OK=1\n")
        println("ANDROID_CELLS_OK=1")
        flush()
    }
}
