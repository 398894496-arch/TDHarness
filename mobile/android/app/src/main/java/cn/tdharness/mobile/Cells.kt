package cn.tdharness.mobile

// company-phone-bind-v1: one app, several companies, each in a cell of its own — never mixed up. The same rules as
// the iPhone's mobile/ios/TDH/Cells.swift (read it for the why): a cell is one company's server (its host, its
// addresses, its own roots); what the phone keeps for a company is kept under that cell's id; every request of a
// cell goes through that cell's Link, whose certificate check accepts only that cell's roots and host. A cell is
// bound by the company's code (server/phone_bind.py): fingerprints only; the certificates are fetched, checked, and
// the server asked again over the checked connection.
//
// Plain JVM (no Android class): CellsTest checks it against real TLS servers (scripts/prove-phone-cells.sh).

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.net.Socket
import java.net.URI
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Base64
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSession
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager

class Reply(val code: Int, val json: JSONObject)

class Offline : IOException("暂时连不上服务器，请检查网络后再试")

/** A request of one cell for an address that is not that cell's own (never sent). */
class Elsewhere : IOException("这个地址不是当前公司的服务器，没有发出")

// ---- a company on this phone ----------------------------------------------------------------------------------------

data class CompanySite(
    val id: String, val name: String, val host: String, val port: Int, val addresses: List<String>,
    val ca: String, val moreCa: List<String> = emptyList(), val logo: String? = null, val legacy: Boolean = false,
) {
    val roots: List<String> get() = listOf(ca) + moreCa

    /** Where to look for the server, in order: a bare host or address on the login port, an https URL as it is (a
     *  plain http address only for the installer's own company: a local test server in its site.json). */
    val candidates: List<String>
        get() = addresses.mapNotNull { a ->
            if (a.contains("://")) {
                val s = a.substringBefore("://").lowercase()
                if (s == "https" || (s == "http" && legacy)) a.trimEnd('/') else null
            } else "https://$a:$port"
        }

    val logoBytes: ByteArray? get() = logo?.let { runCatching { Base64.getDecoder().decode(it) }.getOrNull() }

    fun toJson(): JSONObject = JSONObject().put("id", id).put("name", name).put("host", host).put("port", port)
        .put("addresses", JSONArray(addresses)).put("ca", ca).put("more_ca", JSONArray(moreCa)).put("logo", logo ?: "")
        .put("legacy", legacy)

    companion object {
        fun fromJson(j: JSONObject): CompanySite? {
            val id = j.optString("id"); val host = j.optString("host"); val ca = j.optString("ca")
            if (id.isEmpty() || host.isEmpty() || ca.isEmpty()) return null
            return CompanySite(id, j.optString("name", "TDH"), host, j.optInt("port", 8443), strings(j.optJSONArray("addresses")),
                ca, strings(j.optJSONArray("more_ca")), j.optString("logo").ifEmpty { null }, j.optBoolean("legacy"))
        }
    }
}

internal fun strings(a: JSONArray?): List<String> = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.opt(it) as? String }

object CellID {
    private val PEM = Regex("-----BEGIN CERTIFICATE-----([\\s\\S]+?)-----END CERTIFICATE-----")

    fun der(pem: String): ByteArray? = PEM.find(pem)?.groupValues?.get(1)?.let {
        runCatching { Base64.getDecoder().decode(it.replace(Regex("\\s"), "")) }.getOrNull()
    }

    fun certificate(pem: String): X509Certificate? = der(pem)?.let {
        runCatching { CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(it)) as X509Certificate }.getOrNull()
    }

    fun hex(b: ByteArray): String = b.joinToString("") { "%02x".format(it) }

    /** SHA-256 of the certificate (DER), lowercase hex; "" when it is not one. */
    fun fingerprint(pem: String): String {
        val d = der(pem) ?: return ""
        if (certificate(pem) == null) return ""
        return hex(MessageDigest.getInstance("SHA-256").digest(d))
    }

    /** sha256(host + "\n" + root fingerprint), 24 hex digits (server/phone_bind.py cell_id, the iPhone's CellID). */
    fun make(host: String, caFingerprint: String): String =
        hex(MessageDigest.getInstance("SHA-256").digest((host.lowercase() + "\n" + caFingerprint.lowercase()).toByteArray())).take(24)
}

object BindRules {
    private val HOST = Regex("^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$")
    private val BARE = Regex("^[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?$")
    private val HTTPS = Regex("^https://[A-Za-z0-9.-]{1,253}(:[0-9]{1,5})?/?$")
    private val FP = Regex("^[0-9a-f]{64}$")

    fun host(s: String) = s.length <= 253 && HOST.matches(s)
    fun address(s: String) = s.length <= 260 && (BARE.matches(s) || HTTPS.matches(s))
    fun fingerprint(s: String) = FP.matches(s)
    fun name(s: String) = s.filter { it.code >= 0x20 && it.code != 0x7f }.trim().take(40)
    fun logo(b64: String?): String? {
        val d = b64?.let { runCatching { Base64.getDecoder().decode(it) }.getOrNull() } ?: return null
        val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        return if (d.size <= 48 * 1024 && d.size >= 8 && d.copyOf(8).contentEquals(png)) b64 else null
    }
}

class BindError(val kind: Kind) : Exception() {
    enum class Kind { NotOurs, BadCode, Unreachable, Fingerprint, HostMismatch, NotChecked }

    override val message: String
        get() = when (kind) {
            Kind.NotOurs -> "这不是 TDH 的公司绑定码"
            Kind.BadCode -> "绑定码读不出来，请重新扫"
            Kind.Unreachable -> "连不上这家公司的服务器，请连上公司网络或稍后再试"
            Kind.Fingerprint -> "服务器的证书和绑定码对不上，已拒绝绑定（二维码可能被换过）"
            Kind.HostMismatch -> "服务器说的地址和绑定码对不上，已拒绝绑定"
            Kind.NotChecked -> "服务器的证书核对没通过，已拒绝绑定"
        }
}

/** What a company's code carries: where, and the fingerprints its roots must have. */
data class BindTicket(val name: String, val host: String, val port: Int, val addresses: List<String>, val ca: String, val moreCa: List<String>) {
    val id: String get() = CellID.make(host, ca)

    companion object {
        const val PREFIX = "tdh://bind?d="

        fun parse(text: String): BindTicket {
            val t = text.trim()
            if (!t.startsWith(PREFIX)) throw BindError(BindError.Kind.NotOurs)
            val d = t.removePrefix(PREFIX).substringBefore('&').substringBefore('#')
            if (d.length > 8192) throw BindError(BindError.Kind.BadCode)
            val j = runCatching { JSONObject(String(Base64.getUrlDecoder().decode(d.trimEnd('=')), Charsets.UTF_8)) }.getOrNull()
                ?: throw BindError(BindError.Kind.BadCode)
            val host = j.opt("host") as? String ?: ""
            val port = (j.opt("port") as? Number)?.toInt() ?: 0
            val ca = j.opt("ca") as? String ?: ""
            if ((j.opt("v") as? Number)?.toInt() != 1 || !BindRules.host(host) || port !in 1..65535 || !BindRules.fingerprint(ca)) {
                throw BindError(BindError.Kind.BadCode)
            }
            val addresses = strings(j.optJSONArray("addresses")).filter(BindRules::address).take(8)
            val more = strings(j.optJSONArray("more_ca"))
            if (addresses.isEmpty() || more.size > 4 || !more.all(BindRules::fingerprint)) throw BindError(BindError.Kind.BadCode)
            return BindTicket(BindRules.name(j.optString("name")), host, port, addresses, ca, more)
        }
    }
}

/** A server's answer at /company/login/phone-bind. */
class BindAnswer(val name: String, val host: String, val port: Int, val addresses: List<String>, val ca: String, val moreCa: List<String>, val logo: String?) {
    companion object {
        fun from(j: JSONObject): BindAnswer? {
            if (!j.optBoolean("ok")) return null
            val host = j.opt("host") as? String ?: return null
            val port = (j.opt("port") as? Number)?.toInt() ?: return null
            val ca = j.opt("ca") as? String ?: return null
            return BindAnswer(j.optString("name"), host, port, strings(j.optJSONArray("addresses")), ca,
                strings(j.optJSONArray("more_ca")), j.optString("logo").ifEmpty { null })
        }
    }
}

object Bind {
    /** The roots a server handed over, against its code: the company root's fingerprint and every entry root's must be
     *  the code's (the same set), the host and port the code's. */
    fun check(t: BindTicket, a: BindAnswer): CompanySite {
        if (a.host.lowercase() != t.host || a.port != t.port) throw BindError(BindError.Kind.HostMismatch)
        if (CellID.fingerprint(a.ca) != t.ca) throw BindError(BindError.Kind.Fingerprint)
        val more = a.moreCa.map(CellID::fingerprint)
        if (more.size != t.moreCa.size || more.toSet() != t.moreCa.toSet() || more.contains("")) throw BindError(BindError.Kind.Fingerprint)
        val addresses = a.addresses.filter(BindRules::address).take(8)
        val name = BindRules.name(a.name).ifEmpty { t.name.ifEmpty { "TDH" } }
        return CompanySite(t.id, name, t.host, t.port, addresses.ifEmpty { t.addresses }, a.ca, a.moreCa, BindRules.logo(a.logo))
    }

    /** Binds the company a code names: its roots fetched without trust (nothing sent but the request), checked against
     *  the code, then the server asked again over a connection only those roots and that host pass. */
    suspend fun run(t: BindTicket, timeoutMs: Int = 8000): CompanySite = withContext(Dispatchers.IO) {
        val draft = CompanySite(t.id, t.name, t.host, t.port, t.addresses, "")
        var refused: BindError? = null
        val found: CompanySite? = withTimeoutOrNull(timeoutMs.toLong() * 2) {
            coroutineScope {
                val first = CompletableDeferred<CompanySite?>()
                val left = AtomicInteger(draft.candidates.size)
                if (left.get() == 0) first.complete(null)
                val jobs = draft.candidates.map { base ->
                    launch(Dispatchers.IO) {
                        val a = openFetch("$base/company/login/phone-bind", timeoutMs)?.let { BindAnswer.from(it) }
                        if (a != null) {
                            try { first.complete(check(t, a)) } catch (e: BindError) { if (refused == null) refused = e }
                        }
                        if (left.decrementAndGet() == 0) first.complete(null)
                    }
                }
                val r = first.await()
                jobs.forEach { it.cancel() }
                r
            }
        }
        if (found == null) throw refused ?: BindError(BindError.Kind.Unreachable)
        val link = Link(found)
        val again = runCatching { link.call("GET", "/company/login/phone-bind", timeoutMs = timeoutMs) }.getOrNull()
            ?.takeIf { it.code == 200 }?.let { BindAnswer.from(it.json) } ?: throw BindError(BindError.Kind.NotChecked)
        check(t, again)
    }

    /** No trust: only for reading a server's roots, which are then checked against the code. */
    private fun openFetch(url: String, timeoutMs: Int): JSONObject? = try {
        val any = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) = throw CertificateException()
            override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        }
        val ctx = SSLContext.getInstance("TLS").apply { init(null, arrayOf<TrustManager>(any), null) }
        val c = URL(url).openConnection() as HttpsURLConnection
        c.sslSocketFactory = ctx.socketFactory
        c.hostnameVerifier = HostnameVerifier { _, _ -> true }
        c.connectTimeout = timeoutMs
        c.readTimeout = timeoutMs
        c.useCaches = false
        c.instanceFollowRedirects = false
        if (c.responseCode != 200) null else JSONObject(c.inputStream.bufferedReader().use { it.readText() })
    } catch (e: Exception) {
        null
    }
}

// ---- the certificate check of a cell --------------------------------------------------------------------------------

/**
 * A server certificate of a cell must chain to one of that cell's roots (only those, never the phone's store) and name
 * that cell's host (exactly, in its subjectAltName), whatever address was dialled. Both are checked in the trust
 * manager itself, so no client (HttpsURLConnection, OkHttp, a raw socket) can skip the name.
 */
class CellTrust(site: CompanySite) : X509ExtendedTrustManager() {
    val host = site.host
    private val base: X509TrustManager

    init {
        val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }
        site.roots.mapNotNull(CellID::certificate).forEachIndexed { i, c -> ks.setCertificateEntry("root$i", c) }
        base = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(ks) }
            .trustManagers.filterIsInstance<X509TrustManager>().first()
    }

    fun names(cert: X509Certificate?): Boolean =
        cert?.subjectAlternativeNames?.any { (it[0] as? Int) == 2 && (it[1] as? String).equals(host, ignoreCase = true) } == true

    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
        if (chain.isEmpty()) throw CertificateException("no certificate")
        base.checkServerTrusted(chain, authType)
        if (!names(chain[0])) throw CertificateException("not for $host")
    }

    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String, socket: Socket?) = checkServerTrusted(chain, authType)
    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String, engine: SSLEngine?) = checkServerTrusted(chain, authType)
    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) = throw CertificateException("no clients")
    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String, socket: Socket?) = throw CertificateException("no clients")
    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String, engine: SSLEngine?) = throw CertificateException("no clients")
    override fun getAcceptedIssuers(): Array<X509Certificate> = base.acceptedIssuers

    /** The same name check after the handshake (HttpsURLConnection, OkHttp and the relay's socket all ask it). */
    val verifier = HostnameVerifier { _, session: SSLSession ->
        names(runCatching { session.peerCertificates.firstOrNull() as? X509Certificate }.getOrNull())
    }
}

// ---- the network of a cell ------------------------------------------------------------------------------------------

/**
 * One cell's way to its server: its own TLS context (its own check), the address found for it, and requests that can
 * only go to that address. One per cell (Link.of): a request knows its cell by the Link it is made through, never by
 * which company is in front.
 */
class Link(val site: CompanySite) {
    val trust = CellTrust(site)
    val ssl: SSLContext = SSLContext.getInstance("TLS").apply { init(null, arrayOf<TrustManager>(trust), null) }
    val names: HostnameVerifier get() = trust.verifier

    /** The chat's WebSocket and anything else long-lived, with the same check. */
    val http: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .sslSocketFactory(ssl.socketFactory, trust)
            .hostnameVerifier(trust.verifier)
            .pingInterval(25, TimeUnit.SECONDS)
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.SECONDS)
            .build()
    }

    @Volatile var base: String? = null
        private set
    private val lock = Any()
    private var searching: Deferred<String?>? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun forget() { base = null }

    /** The Host header the server expects (the relay's rewritten requests). */
    fun hostHeader(): String = site.host + if (site.port == 443) "" else ":${site.port}"

    suspend fun findServer(): String? {
        val d = synchronized(lock) { searching?.takeIf { it.isActive } ?: scope.async { search() }.also { searching = it } }
        return d.await()
    }

    private suspend fun search(): String? {
        base?.let { if (answers(it)) return it }
        val cands = site.candidates
        if (cands.isEmpty()) return null
        val found = withTimeoutOrNull(8000) {
            coroutineScope {
                val first = CompletableDeferred<String?>()
                val left = AtomicInteger(cands.size)
                val jobs = cands.map { u ->
                    launch(Dispatchers.IO) {
                        if (answers(u)) first.complete(u)
                        if (left.decrementAndGet() == 0) first.complete(null)
                    }
                }
                val r = first.await()
                jobs.forEach { it.cancel() }
                r
            }
        }
        base = found
        return found
    }

    private fun answers(root: String): Boolean = try {
        val c = open("$root/company/login", 4000)
        c.responseCode
        c.disconnect()
        true
    } catch (e: Exception) {
        false
    }

    private fun origin(u: String): Triple<String, String, Int>? = runCatching {
        val x = URI(u)
        val s = x.scheme.lowercase()
        Triple(s, x.host.lowercase(), if (x.port > 0) x.port else if (s == "http") 80 else 443)
    }.getOrNull()

    /** Whether `url` is one of this cell's own server addresses (scheme, host and port). */
    fun owns(url: String): Boolean {
        val o = origin(url) ?: return false
        return (site.candidates + listOfNotNull(base)).any { origin(it) == o }
    }

    /** `path` on this cell's server; an absolute URL naming one of the cell's own addresses (or its host) goes to the
     *  address found now; any other address is refused before anything is sent. */
    suspend fun url(path: String): String {
        val root = base ?: findServer() ?: throw Offline()
        if (path.startsWith("/")) return root + path
        if (!path.contains("://")) return "$root/$path"
        val o = origin(path) ?: throw Elsewhere()
        val own = o.first == "https" && o.second == site.host.lowercase() && o.third == site.port
        if (!owns(path) && !own) throw Elsewhere()
        val x = URI(path)
        return root + (x.rawPath ?: "") + (x.rawQuery?.let { "?$it" } ?: "")
    }

    /** A connection to this cell's own server only (its trust, its name check). */
    fun open(url: String, timeoutMs: Int): HttpsURLConnection {
        if (!owns(url)) throw Elsewhere()
        val c = URL(url).openConnection() as? HttpsURLConnection ?: throw Elsewhere()
        c.sslSocketFactory = ssl.socketFactory
        c.hostnameVerifier = trust.verifier
        c.connectTimeout = minOf(timeoutMs, 10000)
        c.readTimeout = timeoutMs
        c.useCaches = false
        c.instanceFollowRedirects = false
        return c
    }

    suspend fun call(
        method: String, path: String, body: JSONObject? = null, token: String? = null,
        timeoutMs: Int = 20000, headers: Map<String, String> = emptyMap(),
    ): Reply = withContext(Dispatchers.IO) {
        val target = url(path)
        try {
            val c = open(target, timeoutMs)
            c.requestMethod = method
            token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
            headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
            c.setRequestProperty("Accept", "application/json")
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val code = c.responseCode
            val text = (if (code >= 400) c.errorStream else c.inputStream)?.bufferedReader()?.use { it.readText() } ?: ""
            Reply(code, runCatching { JSONObject(text) }.getOrElse { JSONObject() })
        } catch (e: Elsewhere) {
            throw e
        } catch (e: IOException) {
            base = null
            throw Offline()
        }
    }

    /** A file from the server to [to]; its type, or null. */
    suspend fun download(path: String, token: String, to: File): String? = withContext(Dispatchers.IO) {
        try {
            val c = open(url(path), 120000)
            c.setRequestProperty("Authorization", "Bearer $token")
            if (c.responseCode != 200) return@withContext null
            to.parentFile?.mkdirs()
            c.inputStream.use { i -> to.outputStream().use { o -> i.copyTo(o) } }
            c.contentType
        } catch (e: IOException) {
            base = null
            null
        }
    }

    companion object {
        private val links = HashMap<String, Link>()

        @Synchronized fun of(site: CompanySite): Link =
            links[site.id]?.takeIf { it.site == site } ?: Link(site).also { links[site.id] = it }

        @Synchronized fun drop(id: String) { links.remove(id) }

        /** Another network: every cell looks for its server again. */
        @Synchronized fun forgetAll() { links.values.forEach { it.forget() } }
    }
}

// ---- what the phone keeps, per cell ---------------------------------------------------------------------------------

/** Plain storage (SharedPreferences in the app; a map in the test). */
interface KV {
    fun get(key: String): String?
    fun put(key: String, value: String)
    fun remove(key: String)
    fun keys(): Set<String>
}

/** A cell's names: "c.<id>.<name>". Another cell's never come out of it. */
class CellStore(val id: String, private val kv: KV) {
    val prefix = "c.$id."
    fun get(name: String): String? = kv.get(prefix + name)
    fun put(name: String, value: String) = kv.put(prefix + name, value)
    fun remove(name: String) = kv.remove(prefix + name)
    fun wipe() { kv.keys().filter { it.startsWith(prefix) }.forEach(kv::remove) }

    /** One id per company on this phone (the server ties a remembered sign-in to it; another company never sees it). */
    val deviceId: String
        get() = get("device_id")?.takeIf { it.isNotEmpty() } ?: UUID.randomUUID().toString().also { put("device_id", it) }

    /** The web views' profile of this cell (WebViewCompat.setProfile); the installer's company keeps the default one. */
    fun webProfile(legacy: Boolean): String = if (legacy) "Default" else "c-$id"
}

/** The cells (filesDir/cells.json; no secret in it). */
class CellBook(private val file: File) {
    var active: String = ""
        private set
    var cells: List<CompanySite> = emptyList()
        private set
    /** The installer's company has been carried over ("-": nothing to carry): never again. */
    var bundled: String = ""
        private set

    init {
        runCatching {
            val j = JSONObject(file.readText())
            active = j.optString("active")
            bundled = j.optString("bundled")
            val a = j.optJSONArray("cells") ?: JSONArray()
            cells = (0 until a.length()).mapNotNull { a.optJSONObject(it)?.let(CompanySite::fromJson) }
        }
    }

    val current: CompanySite? get() = cells.firstOrNull { it.id == active } ?: cells.firstOrNull()
    fun cell(id: String) = cells.firstOrNull { it.id == id }

    fun save() {
        file.parentFile?.mkdirs()
        val tmp = File(file.path + ".tmp")
        tmp.writeText(JSONObject().put("active", active).put("bundled", bundled).put("cells", JSONArray(cells.map { it.toJson() })).toString())
        if (!tmp.renameTo(file)) { file.delete(); tmp.renameTo(file) }
    }

    fun put(s: CompanySite) {
        val i = cells.indexOfFirst { it.id == s.id }
        cells = if (i >= 0) cells.toMutableList().also { it[i] = s.copy(legacy = cells[i].legacy) } else cells + s
        save()
    }

    fun activate(id: String) { if (cell(id) != null) { active = id; save() } }

    fun remove(id: String, kv: KV) {
        CellStore(id, kv).wipe()
        cells = cells.filter { it.id != id }
        if (active == id) active = cells.firstOrNull()?.id ?: ""
        save()
    }

    /**
     * The one-company app's own company (its site.json) becomes the first cell, once, when this phone used that app
     * (its device id, sign-in or phone number in prefs "tdh", or anything in prefs "chat"): they move to that cell's
     * names, so nobody is signed out by the upgrade. A fresh install of the shared app gets no cell from the installer.
     */
    fun adoptBundled(siteJson: String?, oldTdh: KV, oldChat: KV, kv: KV): CompanySite? {
        if (bundled.isNotEmpty()) return null
        val j = siteJson?.takeIf { it.isNotBlank() }?.let { runCatching { JSONObject(it) }.getOrNull() }
        val host = j?.optString("host").orEmpty()
        val ca = j?.optString("ca").orEmpty()
        val used = listOf("device_id", "remember", "phone").any { oldTdh.get(it) != null } || oldChat.keys().isNotEmpty()
        if (j == null || host.isEmpty() || CellID.fingerprint(ca).isEmpty() || !used) { bundled = "-"; save(); return null }
        val id = CellID.make(host, CellID.fingerprint(ca))
        val site = CompanySite(id, BindRules.name(j.optString("name")).ifEmpty { "TDH" }, host, j.optInt("port", 8443),
            strings(j.optJSONArray("addresses")).ifEmpty { listOf(host) }, ca, strings(j.optJSONArray("more_ca")), null, true)
        if (cell(id) == null) cells = listOf(site) + cells
        if (active.isEmpty() || cell(active) == null) active = id
        save()
        val store = CellStore(id, kv)
        for (k in listOf("device_id", "remember", "phone")) {
            oldTdh.get(k)?.let { v -> if (store.get(k) == null) store.put(k, v); oldTdh.remove(k) }
        }
        for (k in oldChat.keys()) {
            oldChat.get(k)?.let { v -> if (store.get("chat.$k") == null) store.put("chat.$k", v) }
            oldChat.remove(k)
        }
        bundled = id
        save()
        return cell(id)
    }
}
