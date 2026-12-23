@file:OptIn(ExperimentalMaterial3Api::class)

package com.alsaqr.market.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.graphics.Color
import com.alsaqr.market.data.*
import kotlinx.coroutines.launch

// ---------------- تفاصيل المنتج ----------------
@Composable
fun ProductDetailScreen(vm: AppViewModel, id: Int, onBack: () -> Unit, onCart: () -> Unit) {
    var state by remember { mutableStateOf<UiState<Product>>(UiState.Loading) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(id, reload) {
        state = UiState.Loading
        state = try { UiState.Data(vm.api.product(id)) } catch (e: ApiException) { UiState.Error(e.message ?: "خطأ") }
    }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("تفاصيل المنتج", onBack)
        Box(Modifier.weight(1f)) { LoadState(state, { reload++ }) { p -> ProductDetailBody(vm, p, onCart) } }
    }
}

@Composable
private fun ProductDetailBody(vm: AppViewModel, p: Product, onCart: () -> Unit) {
    var unitIdx by remember { mutableIntStateOf(0) }
    val u = p.units.getOrNull(unitIdx)
    var qty by remember(unitIdx) { mutableDoubleStateOf(u?.minQty ?: 1.0) }
    Column(Modifier.fillMaxSize()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Img(p.imageUrl, Modifier.fillMaxWidth().height(280.dp), scale = ContentScale.Crop)
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(p.categoryName, color = Gold, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(p.name, style = MaterialTheme.typography.titleLarge, color = Navy)
                if (u != null) PriceRow(u.price, u.oldPrice, 22)
                if (p.discountPercent > 0) Text("وفّر ${p.discountPercent}% على هذا المنتج", color = Success, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text(if (p.inStock) "متوفر" else "غير متوفر حالياً", color = if (p.inStock) Success else Danger, fontWeight = FontWeight.SemiBold)
                if (p.units.size > 1) {
                    Text("اختر وحدة الشراء", color = Muted, fontSize = 13.sp)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        p.units.forEachIndexed { i, un ->
                            FilterChip(selected = i == unitIdx, onClick = { unitIdx = i }, label = { Text("${un.label} · ${money(un.price)}") },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Gold, selectedLabelColor = Navy))
                        }
                    }
                }
                if (p.description.isNotBlank()) { HorizontalDivider(color = Line); Text(p.description, color = Ink, lineHeight = 22.sp) }
            }
        }
        if (u != null) Surface(shadowElevation = 12.dp, color = Color.White) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (p.inStock && u.available) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        QtyStepper(qty, u.label, onMinus = { qty = u.clamp(qty - u.step) }, onPlus = { qty = u.clamp(qty + u.step) }, canMinus = qty - u.step >= u.minQty - 1e-9, canPlus = qty + u.step <= u.maxQty + 1e-9)
                        Spacer(Modifier.weight(1f))
                        Text("الإجمالي: ${money(round2(u.price * qty))}", fontWeight = FontWeight.ExtraBold, color = Navy)
                    }
                    GoldButton("أضف إلى السلة", Modifier.fillMaxWidth()) { vm.addToCart(p, u, qty) }
                } else GoldButton("غير متوفر", Modifier.fillMaxWidth(), enabled = false) {}
            }
        }
    }
}

// ---------------- السلة ----------------
@Composable
fun CartScreen(vm: AppViewModel, onProduct: (Int) -> Unit, onCheckout: () -> Unit, onShop: () -> Unit) {
    val cart by vm.cart.collectAsState()
    val cfg by vm.config.collectAsState()
    LaunchedEffect(Unit) { vm.refreshCart() }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("سلة المشتريات")
        if (cart.isEmpty()) {
            Column(Modifier.fillMaxSize(), Arrangement.Center, Alignment.CenterHorizontally) {
                EmptyBox("🛒", "سلتك فارغة، ابدأ التسوق وأضف منتجاتك"); GoldButton("تصفح المنتجات", onClick = onShop)
            }
        } else {
            val sub = round2(cart.sumOf { it.total })
            val fee = cfg?.feeFor(sub) ?: 0.0
            val minOrder = cfg?.minOrder ?: 0.0
            val blocked = cart.any { !it.available }
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(cart, key = { it.unitId }) { l ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(containerColor = Color.White),
                        shape = RoundedCornerShape(28.dp),
                        elevation = CardDefaults.cardElevation(defaultElevation = 5.dp)
                    ) {
                        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Img(l.imageUrl, Modifier.size(82.dp).clip(RoundedCornerShape(12.dp)))
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text(l.name, fontWeight = FontWeight.ExtraBold, maxLines = 2, color = Ink, lineHeight = 21.sp)
                                    Text("${l.unitLabel} · ${money(l.unitPrice)}", color = Muted, fontSize = 13.sp)
                                    if (!l.available) Text("غير متوفر حالياً، احذفه للمتابعة", color = Danger, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                }
                                IconButton(onClick = { vm.remove(l.unitId) }) {
                                    Icon(Icons.Filled.Delete, "حذف المنتج من السلة", tint = Danger, modifier = Modifier.size(27.dp))
                                }
                            }
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(money(l.total), fontWeight = FontWeight.ExtraBold, color = Navy, fontSize = 17.sp)
                                QtyStepper(l.qty, "", onMinus = { vm.setQty(l.unitId, l.qty - l.step) }, onPlus = { vm.setQty(l.unitId, l.qty + l.step) },
                                    canMinus = l.qty - l.step >= l.minQty - 1e-9, canPlus = l.available && l.qty + l.step <= l.maxQty + 1e-9)
                            }
                        }
                    }
                }
            }
            Surface(shadowElevation = 12.dp, color = Color.White) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SummaryRow("المجموع", money(sub))
                    SummaryRow("التوصيل", if (fee == 0.0) "مجاني" else money(fee))
                    SummaryRow("الإجمالي", money(sub + fee), bold = true)
                    if (minOrder > 0 && sub < minOrder) Text("الحد الأدنى للطلب ${money(minOrder)}", color = Danger, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    GoldButton("متابعة إتمام الطلب", Modifier.fillMaxWidth(), enabled = !blocked && sub >= minOrder, onClick = onCheckout)
                }
            }
        }
    }
}

@Composable
fun SummaryRow(label: String, value: String, bold: Boolean = false) {
    Row { Text(label, Modifier.weight(1f), color = if (bold) Navy else Muted, fontWeight = if (bold) FontWeight.ExtraBold else FontWeight.Normal, fontSize = if (bold) 17.sp else 14.sp)
        Text(value, fontWeight = if (bold) FontWeight.ExtraBold else FontWeight.SemiBold, color = Navy, fontSize = if (bold) 17.sp else 14.sp) }
}

// ---------------- إتمام الطلب (الدفع عند الاستلام + واتساب) ----------------
@Composable
fun CheckoutScreen(vm: AppViewModel, onBack: () -> Unit, onPlaced: (Order) -> Unit) {
    val cart by vm.cart.collectAsState()
    val cfg by vm.config.collectAsState()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val user = vm.user
    var name by remember { mutableStateOf(user?.name ?: "") }
    var phone by remember { mutableStateOf(user?.phone ?: "") }
    var address by remember { mutableStateOf(vm.lastAddress) }
    var notes by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val sub = round2(cart.sumOf { it.total }); val fee = cfg?.feeFor(sub) ?: 0.0
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("إتمام الطلب", onBack)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("بيانات التوصيل", style = MaterialTheme.typography.titleMedium, color = Navy)
            Field(name, { name = it }, "الاسم بالكامل")
            Field(phone, { phone = it }, "رقم الهاتف", KeyboardType.Phone)
            Field(address, { address = it }, "العنوان بالتفصيل (المنطقة، الشارع، رقم العقار)", minLines = 2)
            Field(notes, { notes = it }, "ملاحظات للطلب (اختياري)")
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp)) {
                Column(Modifier.padding(14.dp)) {
                    Text("طريقة الدفع", fontWeight = FontWeight.Bold, color = Navy)
                    Text("💵 الدفع عند الاستلام", color = Ink)
                    cfg?.deliveryNote?.takeIf { it.isNotBlank() }?.let { Text(it, color = Muted, fontSize = 12.sp) }
                }
            }
            Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(14.dp)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("ملخص الطلب (${cart.size} صنف)", color = GoldLight, fontWeight = FontWeight.Bold)
                    cart.forEach { Text("• ${it.name} (${it.unitLabel}) × ${qtyText(it.qty)} = ${money(it.total)}", color = Color.White, fontSize = 13.sp) }
                    HorizontalDivider(color = Color(0x33FFFFFF))
                    Text("المجموع ${money(sub)} + توصيل ${if (fee == 0.0) "مجاني" else money(fee)}", color = Color.White)
                    Text("الإجمالي ${money(sub + fee)}", color = Gold, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                }
            }
            error?.let { Text(it, color = Danger, fontWeight = FontWeight.Bold) }
        }
        Surface(shadowElevation = 12.dp, color = Color.White) {
            GoldButton(if (busy) "جارٍ إرسال الطلب…" else "تأكيد الطلب وإرساله عبر واتساب", Modifier.fillMaxWidth().padding(16.dp), enabled = !busy && cart.isNotEmpty()) {
                busy = true; error = null
                scope.launch {
                    try {
                        val order = vm.placeOrder(name, phone, address, notes)
                        sendWhatsApp(ctx, cfg?.whatsapp.orEmpty(), cfg?.storeName.orEmpty(), order)
                        onPlaced(order)
                    } catch (e: ApiException) { error = e.message; vm.refreshCart() } finally { busy = false }
                }
            }
        }
    }
}

@Composable
fun Field(value: String, onChange: (String) -> Unit, label: String, type: KeyboardType = KeyboardType.Text, minLines: Int = 1, password: Boolean = false) {
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth(), label = { Text(label) }, minLines = minLines, singleLine = minLines == 1,
        keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else type),
        visualTransformation = if (password) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White, focusedBorderColor = Gold, unfocusedBorderColor = Line, focusedLabelColor = Navy))
}

fun orderWhatsAppText(store: String, o: Order): String = buildString {
    appendLine("*طلب جديد – $store*")
    appendLine("رقم الطلب: ${o.orderNo}")
    appendLine("الاسم: ${o.customerName}"); appendLine("الهاتف: ${o.phone}"); appendLine("العنوان: ${o.address}")
    appendLine("-------------")
    o.items.forEach { appendLine("• ${it.name} (${it.unitLabel}) × ${qtyText(it.qty)} = ${money(it.lineTotal)}") }
    appendLine("-------------")
    appendLine("المجموع: ${money(o.subtotal)}")
    appendLine("التوصيل: ${if (o.deliveryFee == 0.0) "مجاني" else money(o.deliveryFee)}")
    appendLine("*الإجمالي: ${money(o.total)}*")
    appendLine("الدفع: عند الاستلام")
    if (o.notes.isNotBlank()) appendLine("ملاحظات: ${o.notes}")
}

fun sendWhatsApp(ctx: Context, number: String, store: String, o: Order) {
    if (number.isBlank()) return
    val url = "https://wa.me/${number.filter { it.isDigit() }}?text=${Uri.encode(orderWhatsAppText(store, o))}"
    try { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {}
}
