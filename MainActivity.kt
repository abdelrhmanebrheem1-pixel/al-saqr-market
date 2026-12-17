package com.alsaqr.market

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import com.alsaqr.market.ui.AppRoot
import com.alsaqr.market.ui.AppViewModel
import com.alsaqr.market.ui.SaqrTheme

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { SaqrTheme { AppRoot(vm) } }
    }
}
