package cn.tdharness.mobile

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject

/** Someone signed in to one company: everything sent with their token goes through that company's Link only. */
class Person(
    val login: String, val role: String, val deptName: String, val token: String, val serverDesk: Boolean,
    val name: String = "", val link: Link,
) {
    val roleText: String
        get() = when (role) { "admin" -> "管理员"; "director" -> "主管"; else -> "员工" }
}

enum class Phase { Starting, Offline, SignedOut, SignedIn }

/**
 * Who is signed in to the company in front. A sign-in asks to be remembered on this device (company-login-remember-v1):
 * the server gives a device token that signs the person in again at the next start (/company/login/resume) until it
 * expires or the person signs out.
 * company-phone-bind-v1: the session is of one company (cell) at a time — its Link, its remembered sign-in, its device
 * id and its last phone number, kept under its names (CellStore). The same phone number in two companies is two
 * accounts, each signed in on its own; switching (Companies.switchTo) starts the other company's session afresh.
 */
object Session {
    var phase by mutableStateOf(Phase.Starting)
    var person by mutableStateOf<Person?>(null)
    var problem by mutableStateOf("")
    var site by mutableStateOf<CompanySite?>(null)
        private set
    var link: Link? = null
        private set
    private var store: CellStore? = null

    /** The company in front (none: nothing bound yet). */
    fun use(s: CompanySite?, kv: KV) {
        site = s
        link = s?.let { Link.of(it) }
        store = s?.let { CellStore(it.id, kv) }
        person = null
        problem = ""
        phase = Phase.Starting
    }

    val deviceId: String get() = store?.deviceId ?: ""

    var lastPhone: String
        get() = store?.get("phone") ?: ""
        set(v) { store?.put("phone", v) }

    /** Debug builds only: a device id and a remember token for a test account, for the company in front. */
    fun seed(device: String, remember: String) {
        store?.put("device_id", device)
        store?.put("remember", remember)
    }

    suspend fun resume() {
        val l = link ?: return
        val tok = store?.get("remember")
        if (tok.isNullOrBlank()) { phase = Phase.SignedOut; return }
        phase = Phase.Starting
        try {
            val r = l.call("POST", "/company/login/resume", JSONObject().put("token", tok).put("device_id", deviceId))
            if (link !== l) return
            if (r.code == 200 && r.json.optBoolean("ok")) {
                take(r.json, l)
            } else {
                if (r.code == 401) store?.remove("remember")
                problem = r.json.optString("hint")
                phase = Phase.SignedOut
            }
        } catch (e: Offline) {
            if (link !== l) return
            problem = e.message ?: ""
            phase = Phase.Offline
        }
    }

    /** 获取验证码: null when sent, else what to tell the person. */
    suspend fun sendCode(phone: String): String? = try {
        val l = link ?: throw Offline()
        val r = l.call("POST", "/company/login/sms-code", JSONObject().put("phone", phone))
        // company-sms-already-sent-v1: a code sent under a minute ago is still good: go on to typing it in.
        if (r.code == 200 && r.json.optBoolean("ok")) null
        else if (r.code == 429 && r.json.optString("error") == "wait") null
        else r.json.optString("hint").ifEmpty { "验证码没发出去（${r.code}）" }
    } catch (e: Offline) {
        e.message
    }

    suspend fun signInSms(phone: String, code: String): String? {
        lastPhone = phone
        return finish("/company/login/sms", JSONObject().put("phone", phone).put("code", code))
    }

    suspend fun signInPassword(user: String, password: String): String? =
        finish("/company/login", JSONObject().put("username", user).put("password", password))

    private suspend fun finish(path: String, body: JSONObject): String? = try {
        val l = link ?: throw Offline()
        val st = store
        body.put("remember", true).put("device_id", deviceId)
        val r = l.call("POST", path, body)
        if (r.code == 200 && r.json.optBoolean("ok")) {
            if (link === l) {
                r.json.optString("remember_token").takeIf { it.isNotEmpty() }?.let { st?.put("remember", it) }
                take(r.json, l)
            }
            null
        } else {
            r.json.optString("hint").ifEmpty { "没登录上（${r.code}）" }
        }
    } catch (e: Offline) {
        e.message
    }

    private fun take(j: JSONObject, l: Link) {
        val p = Person(
            login = j.optString("login"), role = j.optString("role"),
            deptName = j.optString("dept_name").ifEmpty { j.optString("dept") },
            token = j.optString("gw_token"), serverDesk = j.optBoolean("server_desk"), name = j.optString("name"), link = l,
        )
        Diag.bind(p)
        person = p
        problem = ""
        phase = Phase.SignedIn
    }

    /** Another company comes in front: this one's person goes (its sign-in stays remembered on this phone). */
    fun leave() {
        Diag.bind(null)
        person = null
        phase = Phase.Starting
    }

    /** This company's server forgets this phone's remembered sign-in (the company is taken off the phone). */
    suspend fun forgetRemote(s: CompanySite, kv: KV) {
        val st = CellStore(s.id, kv)
        val tok = st.get("remember")
        if (!tok.isNullOrBlank()) runCatching { Link.of(s).call("POST", "/company/login/forget", JSONObject().put("token", tok)) }
        st.remove("remember")
    }

    suspend fun signOut() {
        val tok = store?.get("remember")
        if (!tok.isNullOrBlank()) runCatching { link?.call("POST", "/company/login/forget", JSONObject().put("token", tok)) }
        store?.remove("remember")
        Diag.bind(null)
        person = null
        phase = Phase.SignedOut
    }
}
