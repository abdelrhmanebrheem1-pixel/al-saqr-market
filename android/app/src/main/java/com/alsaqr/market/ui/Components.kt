package com.alsaqr.market.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import coil.compose.AsyncImage
import com.alsaqr.market.data.Product
import com.alsaqr.market.data.SaleUnit

sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Error(val msg: String) : UiState<Nothing>
    data class Data<T>(val v: T) : UiState<T>
}

fun money(v: Double): String {
    val r = Math.round(v * 100) / 100.0
    return (if (r == Math.floor(r)) r.toLong().toString() else String.format(java.util.Locale.US, "%.2f", r)) + " ج.م"
}
fun qtyText(q: Double): String = if (q == Math.floor(q)) q.toLong().toString() else q.toString().trimEnd('0').trimEnd('.')

val STATUS_AR = mapOf("new" to "جديد", "confirmed" to "تم التأكيد", "preparing" to "قيد التجهيز", "out_for_delivery" to "في الطريق", "delivered" to "تم التسليم", "cancelled" to "ملغي")
val STATUS_FLOW = listOf("new", "confirmed", "preparing", "out_for_delivery", "delivered")
fun statusColor(s: String): Color = when (s) { "delivered" -> Success; "cancelled" -> Danger; "new" -> Gold; else -> Navy2 }

@Composable
fun Img(url: String?, modifier: Modifier = Modifier, emoji: String = "🛒", scale: ContentScale = ContentScale.Crop) {
    if (url == null) Box(modifier.background(OffWhite), contentAlignment = Alignment.Center) { Text(emoji, fontSize = 30.sp) }
    else AsyncImage(model = url, contentDescription = null, modifier = modifier.background(OffWhite), contentScale = scale)
}

@Composable
fun GoldButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = modifier.heightIn(min = 48.dp), shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Gold, contentColor = Navy, disabledContainerColor = Line, disabledContentColor = Muted)) {
        Text(text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
    }
}

@Composable
fun NavyButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    Button(onClick = onClick, enabled = enabled, modifier = modifier.heightIn(min = 48.dp), shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Navy, contentColor = Color.White)) { Text(text, fontWeight = FontWeight.Bold) }
}

@Composable
fun PriceRow(price: Double, old: Double?, size: Int = 16) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(money(price), fontWeight = FontWeight.ExtraBold, color = Navy, fontSize = size.sp)
        if (old != null) Text(money(old), color = Muted, fontSize = (size - 4).sp, textDecoration = TextDecoration.LineThrough)
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.width(4.dp).height(20.dp).background(Gold, RoundedCornerShape(2.dp)))
        Spacer(Modifier.width(8.dp))
        Text(text, style = MaterialTheme.typography.titleMedium, color = Navy, modifier = Modifier.weight(1f))
        if (action != null) TextButton(onClick = onAction) { Text(action, color = Gold, fontWeight = FontWeight.Bold) }
    }
}

@Composable
fun QtyStepper(qty: Double, unit: String, onMinus: () -> Unit, onPlus: () -> Unit, canMinus: Boolean = true, canPlus: Boolean = true) {
    Row(
        modifier = Modifier.clip(RoundedCornerShape(13.dp)).background(Color(0xFFF7F7F7)).padding(3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        FilledIconButton(onClick = onPlus, enabled = canPlus, modifier = Modifier.size(42.dp), shape = RoundedCornerShape(11.dp),
            colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color(0xFF202020), contentColor = Color.White, disabledContainerColor = Color(0xFFBDBDBD), disabledContentColor = Color.White)
        ) { Icon(Icons.Filled.Add, "زيادة الكمية") }
        Text(qtyText(qty), modifier = Modifier.widthIn(min = 24.dp), textAlign = TextAlign.Center, fontWeight = FontWeight.ExtraBold, color = Ink, fontSize = 16.sp, maxLines = 1)
        FilledIconButton(onClick = onMinus, enabled = canMinus, modifier = Modifier.size(42.dp), shape = RoundedCornerShape(11.dp),
            colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color(0xFF202020), contentColor = Color.White, disabledContainerColor = Color(0xFFBDBDBD), disabledContentColor = Color.White)
        ) { Icon(Icons.Filled.Remove, "تقليل الكمية") }
    }
}

@Composable
fun ProductCard(p: Product, width: Dp? = null, onOpen: () -> Unit, onAdd: () -> Unit) {
    val m = if (width != null) Modifier.width(width) else Modifier.fillMaxWidth()
    Card(m.clickable(onClick = onOpen), shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, Line), elevation = CardDefaults.cardElevation(0.dp)) {
        Column {
            Box {
                Img(p.imageUrl, Modifier.fillMaxWidth().aspectRatio(1.15f))
                if (p.discountPercent > 0) Text("خصم ${p.discountPercent}%", color = Navy, fontWeight = FontWeight.Bold, fontSize = 11.sp,
                    modifier = Modifier.padding(8.dp).background(Gold, RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 3.dp).align(Alignment.TopStart))
                if (!p.inStock) Box(Modifier.matchParentSize().background(Color(0x99FFFFFF)), contentAlignment = Alignment.Center) {
                    Text("غير متوفر", color = Danger, fontWeight = FontWeight.Bold, modifier = Modifier.background(Color.White, RoundedCornerShape(8.dp)).padding(8.dp, 4.dp))
                }
            }
            Column(Modifier.padding(10.dp)) {
                Text(p.name, maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.SemiBold, minLines = 2, color = Ink)
                Text(p.units.firstOrNull()?.label ?: "", color = Muted, fontSize = 12.sp)
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { PriceRow(p.price, p.oldPrice, 15) }
                    FilledIconButton(onClick = onAdd, enabled = p.inStock, modifier = Modifier.size(36.dp), shape = CircleShape,
                        colors = IconButtonDefaults.filledIconButtonColors(containerColor = Gold, contentColor = Navy)) { Icon(Icons.Filled.Add, "أضف للسلة") }
                }
            }
        }
    }
}

@Composable
fun <T> LoadState(state: UiState<T>, onRetry: () -> Unit, content: @Composable (T) -> Unit) {
    when (state) {
        is UiState.Loading -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Gold) }
        is UiState.Error -> ErrorBox(state.msg, onRetry)
        is UiState.Data -> content(state.v)
    }
}

@Composable
fun ErrorBox(msg: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text("⚠️", fontSize = 44.sp)
        Spacer(Modifier.height(8.dp))
        Text(msg, textAlign = TextAlign.Center, color = Ink)
        Spacer(Modifier.height(16.dp))
        NavyButton("إعادة المحاولة", onClick = onRetry)
    }
}

@Composable
fun EmptyBox(emoji: String, text: String) {
    Column(Modifier.fillMaxWidth().padding(40.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text(emoji, fontSize = 52.sp); Spacer(Modifier.height(8.dp)); Text(text, color = Muted, textAlign = TextAlign.Center)
    }
}
