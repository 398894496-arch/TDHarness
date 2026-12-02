package cn.tdharness.mobile

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network

class TDHApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.DEBUG) android.webkit.WebView.setWebContentsDebuggingEnabled(true)
        // company-phone-bind-v1: the companies on this phone (the one-company app's own carried over once).
        Companies.init(this)
        ChatWatch.channels(this)
        // Another network (Wi-Fi in the office, 5G outside): the server is looked for again.
        runCatching {
            getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = Link.forgetAll()
                override fun onLost(network: Network) = Link.forgetAll()
            })
        }
    }
}
