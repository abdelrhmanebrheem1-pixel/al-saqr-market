@file:OptIn(ExperimentalMaterial3Api::class)

package com.alsaqr.market.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.alsaqr.market.data.*
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(vm: AppViewModel, onBack: () -> Unit, onDone: () -> Unit) {
    var register by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(if (register) "إنشاء حساب" else "تسجيل الدخول", onBack)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("مرحباً بك في ماركت الصقر", style = MaterialTheme.typography.titleLarge, color = Navy)
            if (register) Field(name, { name = it }, "الاسم")
            Field(phone, { phone = it }, "رقم الهاتف", androidx.compose.ui.text.input.KeyboardType.Phone)
            Field(pass, { pass = it }, "كلمة المرور (6 أحرف على الأقل)", password = true)
            error?.let { Text(it, color = Danger, fontWeight = FontWeight.Bold) }
            GoldButton(if (busy) "جارٍ التنفيذ…" else if (register) "إنشاء الحساب" else "دخول", Modifier.fillMaxWidth(), enabled = !busy) {
                busy = true; error = null
                scope.launch {
                    try { if (register) vm.register(name, phone, pass) else vm.login(phone, pass); onDone() }
                    catch (e: ApiException) { error = e.message } finally { busy = false }
                }
            }
            TextButton(onClick = { register = !register; error = null }, Modifier.align(Alignment.CenterHorizontally)) {
                Text(if (register) "لدي حساب بالفعل؟ سجّل الدخول" else "ليس لديك حساب؟ أنشئ حساباً جديداً", color = Navy, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
fun StatusChip(s: String) = Text(STATUS_AR[s] ?: s, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold,
    modifier = Modifier.background(statusColor(s), RoundedCornerShape(99.dp)).padding(horizontal = 10.dp, vertical = 3.dp))

@Composable
fun OrdersScreen(vm: AppViewModel, onBack: () -> Unit, onOrder: (String) -> Unit) {
    var items by remember { mutableStateOf<List<Order>>(emptyList()) }
    var page by remember { mutableIntStateOf(0) }
    var hasMore by remember { mutableStateOf(true) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun load() {
        if (loading || !hasMore) return
        loading = true; error = null
        scope.launch {
            try { val r = vm.api.orders(page + 1); items = items + r.items; page = r.page; hasMore = r.hasMore }
            catch (e: ApiException) { error = e.message } finally { loading = false }
        }
    }
    LaunchedEffect(Unit) { load() }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("طلباتي", onBack)
        if (items.isEmpty() && loading) Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Gold) }
        else if (items.isEmpty() && error != null) ErrorBox(error!!) { load() }
        else if (items.isEmpty()) EmptyBox("🧾", "لا توجد طلبات بعد")
        else LazyColumn(contentPadding = PaddingValues(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(items, key = { it.orderNo }) { o ->
                Card(onClick = { onOrder(o.orderNo) }, colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) { Text(o.orderNo, fontWeight = FontWeight.ExtraBold, color = Navy, modifier = Modifier.weight(1f)); StatusChip(o.status) }
                        Text("${o.itemsCount} صنف · ${o.createdAt.take(16)}", color = Muted, fontSize = 12.sp)
                        Text("الإجمالي: ${money(o.total)}", fontWeight = FontWeight.Bold, color = Navy)
                    }
                }
            }
            if (hasMore) item { TextButton(onClick = { load() }, Modifier.fillMaxWidth()) { Text(if (loading) "جارٍ التحميل…" else "تحميل المزيد", color = Gold) } }
        }
    }
}

@Composable
fun OrderDetailScreen(vm: AppViewModel, no: String, justPlaced: Boolean, onBack: () -> Unit) {
    var state by remember { mutableStateOf<UiState<Order>>(UiState.Loading) }
    var reload by remember { mutableIntStateOf(0) }
    val ctx = LocalContext.current
    val cfg by vm.config.collectAsState()
    val scope = rememberCoroutineScope()
    LaunchedEffect(no, reload) {
        state = try { UiState.Data(vm.api.order(no)) } catch (e: ApiException) { UiState.Error(e.message ?: "خطأ") }
    }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("تفاصيل الطلب", onBack)
        LoadState(state, { reload++ }) { o ->
            Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (justPlaced) Text("✅ تم استلام طلبك بنجاح. سنتواصل معك لتأكيد موعد التوصيل.", color = Success, fontWeight = FontWeight.Bold)
                Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(16.dp)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp)) {
                        Text("رقم الطلب", color = GoldLight, fontSize = 12.sp)
                        Text(o.orderNo, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 22.sp)
                        Spacer(Modifier.height(6.dp)); StatusChip(o.status)
                    }
                }
                Text("متابعة الطلب", fontWeight = FontWeight.Bold, color = Navy)
                if (o.status == "cancelled") Text("تم إلغاء هذا الطلب", color = Danger, fontWeight = FontWeight.Bold)
                else STATUS_FLOW.forEach { s ->
                    val done = STATUS_FLOW.indexOf(s) <= STATUS_FLOW.indexOf(o.status)
                    Text((if (done) "● " else "○ ") + (STATUS_AR[s] ?: s), color = if (done) Navy else Muted, fontWeight = if (done) FontWeight.Bold else FontWeight.Normal)
                }
                HorizontalDivider(color = Line)
                o.items.forEach { Text("• ${it.name} (${it.unitLabel}) × ${qtyText(it.qty)} = ${money(it.lineTotal)}", color = Ink) }
                HorizontalDivider(color = Line)
                SummaryRow("المجموع", money(o.subtotal)); SummaryRow("التوصيل", if (o.deliveryFee == 0.0) "مجاني" else money(o.deliveryFee)); SummaryRow("الإجمالي", money(o.total), true)
                Text("📍 ${o.address}", color = Ink); Text("الدفع: عند الاستلام", color = Muted)
                OutlinedButton(onClick = { sendWhatsApp(ctx, cfg?.whatsapp.orEmpty(), cfg?.storeName.orEmpty(), o) }, Modifier.fillMaxWidth()) { Text("إرسال/إعادة إرسال الطلب عبر واتساب") }
                if (o.status == "new") OutlinedButton(onClick = { scope.launch { try { state = UiState.Data(vm.api.cancelOrder(o.orderNo)) } catch (e: ApiException) { vm.messages.tryEmit(e.message ?: "خطأ") } } },
                    Modifier.fillMaxWidth(), colors = ButtonDefaults.outlinedButtonColors(contentColor = Danger)) { Text("إلغاء الطلب") }
            }
        }
    }
}

@Composable
fun AccountScreen(vm: AppViewModel, onLogin: () -> Unit, onOrders: () -> Unit) {
    val session by vm.session.collectAsState()
    val cfg by vm.config.collectAsState()
    val ctx = LocalContext.current
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("حسابي")
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val u = session?.second
            if (u == null) {
                EmptyBox("👤", "سجّل دخولك لمتابعة طلباتك وإتمام الشراء بسرعة")
                GoldButton("تسجيل الدخول / إنشاء حساب", Modifier.fillMaxWidth(), onClick = onLogin)
            } else {
                Card(colors = CardDefaults.cardColors(containerColor = Navy), shape = RoundedCornerShape(16.dp)) {
                    Column(Modifier.fillMaxWidth().padding(16.dp)) { Text(u.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp); Text(u.phone, color = GoldLight) }
                }
                NavyButton("🧾 طلباتي وسجل الطلبات", Modifier.fillMaxWidth(), onClick = onOrders)
                OutlinedButton(onClick = { vm.logout() }, Modifier.fillMaxWidth()) { Text("تسجيل الخروج") }
            }
            cfg?.let { c ->
                HorizontalDivider(color = Line)
                Text("تواصل مع ${c.storeName}", fontWeight = FontWeight.Bold, color = Navy)
                if (c.about.isNotBlank()) Text(c.about, color = Muted)
                if (c.address.isNotBlank()) Text("📍 ${c.address}", color = Ink)
                if (c.phone.isNotBlank()) OutlinedButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${c.phone}"))) } }, Modifier.fillMaxWidth()) { Text("📞 اتصال: ${c.phone}") }
                if (c.whatsapp.isNotBlank()) OutlinedButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/${c.whatsapp}"))) } }, Modifier.fillMaxWidth()) { Text("💬 واتساب") }
            }
        }
    }
}
