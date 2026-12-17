package com.alsaqr.market.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalLayoutDirection

val Navy = Color(0xFF0B1B33)
val Navy2 = Color(0xFF13294B)
val Gold = Color(0xFFC8A24A)
val GoldLight = Color(0xFFE2C779)
val OffWhite = Color(0xFFF6F3EA)
val Line = Color(0xFFE5DFCF)
val Ink = Color(0xFF16233A)
val Muted = Color(0xFF6B7689)
val Danger = Color(0xFFB42318)
val Success = Color(0xFF13795B)

private val scheme = lightColorScheme(
    primary = Navy, onPrimary = Color.White, secondary = Gold, onSecondary = Navy,
    background = OffWhite, onBackground = Ink, surface = Color.White, onSurface = Ink,
    surfaceVariant = Color(0xFFEFEADB), onSurfaceVariant = Muted, outline = Line, error = Danger,
    primaryContainer = Navy2, onPrimaryContainer = Color.White, secondaryContainer = GoldLight, onSecondaryContainer = Navy,
)
private val type = Typography(
    titleLarge = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Bold),
    bodyLarge = TextStyle(fontSize = 15.sp), bodyMedium = TextStyle(fontSize = 14.sp), bodySmall = TextStyle(fontSize = 12.sp),
    labelLarge = TextStyle(fontSize = 14.sp, fontWeight = FontWeight.SemiBold),
)

/** الهوية: كحلي + ذهبي + أوف وايت، واجهة RTL دائماً */
@Composable
fun SaqrTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        MaterialTheme(colorScheme = scheme, typography = type, content = content)
    }
}
