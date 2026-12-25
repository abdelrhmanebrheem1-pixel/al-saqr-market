package com.alsaqr.market

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.*
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.platform.LocalContext
import com.alsaqr.market.ui.Gold
import com.alsaqr.market.ui.GoldLight
import com.alsaqr.market.ui.Navy
import com.alsaqr.market.ui.OffWhite
import com.alsaqr.market.ui.SaqrTheme

private const val STORE_URL = "https://al-saqr-market.mafiareal6.workers.dev/"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(169, 25, 39)
        window.navigationBarColor = android.graphics.Color.rgb(169, 25, 39)
        setContent { SaqrTheme { StorefrontApp() } }
    }
}

@Composable
private fun StorefrontApp() {
    val context = LocalContext.current
    var progress by remember { mutableIntStateOf(0) }
    var pageReady by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var canGoBack by remember { mutableStateOf(false) }

    fun openExternal(raw: String) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(raw)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    val webView = remember {
        WebView(context).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.loadsImagesAutomatically = true
            settings.javaScriptCanOpenWindowsAutomatically = true
            settings.setSupportMultipleWindows(true)
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    val host = uri.host.orEmpty()
                    return if (uri.scheme == "https" && (host == "al-saqr-market.mafiareal6.workers.dev" || host.endsWith(".mafiareal6.workers.dev"))) {
                        false
                    } else {
                        openExternal(uri.toString())
                        true
                    }
                }
                override fun onPageFinished(view: WebView, url: String) {
                    pageReady = true
                    failed = false
                    progress = 100
                    canGoBack = view.canGoBack()
                }
                override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                    canGoBack = view.canGoBack()
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (request.isForMainFrame) failed = true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView, newProgress: Int) {
                    progress = newProgress
                }
                override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message): Boolean {
                    val popup = WebView(context)
                    popup.webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                            openExternal(request.url.toString())
                            v.destroy()
                            return true
                        }
                    }
                    val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false
                    transport.webView = popup
                    resultMsg.sendToTarget()
                    return true
                }
            }
            loadUrl(STORE_URL)
        }
    }
    BackHandler(enabled = canGoBack) { if (webView.canGoBack()) webView.goBack() }
    DisposableEffect(webView) {
        onDispose {
            webView.stopLoading()
            webView.webChromeClient = null
            webView.webViewClient = WebViewClient()
            webView.destroy()
        }
    }

    Box(Modifier.fillMaxSize().background(OffWhite)) {
        AndroidView(factory = { webView }, modifier = Modifier.fillMaxSize())
        if (!pageReady || progress < 100) {
            Box(Modifier.fillMaxSize().background(Navy), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Image(
                        painter = painterResource(id = R.mipmap.ic_launcher),
                        contentDescription = "أيقونة ماركت أبو إسلام",
                        modifier = Modifier.size(112.dp),
                        contentScale = ContentScale.Fit
                    )
                    Spacer(Modifier.height(18.dp))
                    Text("ماركت أبو إسلام", color = Color.White, fontSize = 27.sp, fontWeight = FontWeight.ExtraBold)
                    Text("ABU ISLAM MARKET", color = GoldLight, fontSize = 12.sp, letterSpacing = 2.sp)
                    Spacer(Modifier.height(24.dp))
                    CircularProgressIndicator(color = Gold, progress = { progress / 100f })
                    Text("جارٍ تحميل المتجر…", color = Color.White, fontSize = 13.sp, modifier = Modifier.padding(top = 12.dp))
                }
            }
        }
        if (failed && !pageReady) {
            Box(Modifier.fillMaxSize().background(Navy), contentAlignment = Alignment.Center) {
                Text("تعذر تحميل المتجر. تأكد من الإنترنت ثم أعد فتح التطبيق.", color = Color.White)
            }
        }
    }
}
