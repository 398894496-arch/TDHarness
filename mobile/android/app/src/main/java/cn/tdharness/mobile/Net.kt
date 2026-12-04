package cn.tdharness.mobile

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

// company-phone-bind-v1: there is no one company server any more. Each company the phone is bound to is a cell with
// its own Link (Cells.kt); every request goes through the Link of the cell it belongs to (a signed-in Person carries
// it). assets/site.json, made per site by mobile/ios/make-site.sh, is read once, at the upgrade from the one-company
// app, to become that company's cell (CellBook.adoptBundled).

/** What went wrong on this phone, to the server's log (who, where, what; never anyone's words). At most 60 a run. Said
 *  to the server of the person signed in in front, through their own Link. */
object Diag {
    @Volatile private var who: Person? = null
    private val sent = AtomicInteger(0)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun bind(p: Person?) { who = p }

    fun say(place: String, what: String) {
        val p = who ?: return
        if (sent.incrementAndGet() > 60) return
        scope.launch {
            runCatching {
                p.link.call("POST", "/company/ext/chat/diag", JSONObject().put("where", "android-$place").put("what", what.take(400)), p.token, 10000)
            }
        }
    }
}
