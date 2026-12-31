@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)

package com.alsaqr.market.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.basicMarquee
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.alsaqr.market.data.*
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// ---------------- شاشة البداية ----------------
@Composable
fun SplashScreen(vm: AppViewModel, onReady: () -> Unit) {
    val config by vm.config.collectAsState()
    val err by vm.bootError.collectAsState()
    var minTime by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(1400); minTime = true }
    LaunchedEffect(config, minTime) { if (config != null && minTime) onReady() }
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Navy, Navy2))), Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(112.dp).clip(RoundedCornerShape(28.dp)).background(Gold), Alignment.Center) {
                if (config?.logoUrl != null) Img(config?.logoUrl, Modifier.fillMaxSize(), scale = androidx.compose.ui.layout.ContentScale.Fit)
                else Text("🦅", fontSize = 56.sp)
            }
            Spacer(Modifier.height(20.dp))
            Text(config?.storeName ?: "ماركت الصقر", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold)
            Text("AL SAQR MARKET", color = GoldLight, fontSize = 13.sp, letterSpacing = 3.sp)
            Spacer(Modifier.height(28.dp))
            if (err != null) {
                Text(err!!, color = Color.White, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 32.dp))
                Spacer(Modifier.height(12.dp)); GoldButton("إعادة المحاولة", onClick = { vm.boot() })
            } else CircularProgressIndicator(color = Gold, strokeWidth = 3.dp)
        }
    }
}

// ---------------- الرئيسية ----------------
@Composable
fun HomeScreen(vm: AppViewModel, onSearch: (String) -> Unit, onCategory: (Int) -> Unit, onOffers: () -> Unit, onProduct: (Int) -> Unit, onAll: () -> Unit) {
    val cfg by vm.config.collectAsState()
    val cats by vm.categories.collectAsState()
    val home by vm.home.collectAsState()
    var q by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { vm.refreshHome() }
    val c = cfg ?: return
    LazyColumn(Modifier.fillMaxSize().background(OffWhite)) {
        item {
            Column(Modifier.fillMaxWidth().background(Navy).padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(Gold), Alignment.Center) {
                        if (c.logoUrl != null) Img(c.logoUrl, Modifier.fillMaxSize(), scale = androidx.compose.ui.layout.ContentScale.Fit) else Text("🦅", fontSize = 24.sp)
                    }
                    Spacer(Modifier.width(10.dp))
                    Column {
                        Text(c.storeName, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 18.sp)
                        Text(c.tagline.ifBlank { "AL SAQR MARKET" }, color = GoldLight, fontSize = 12.sp)
                    }
                }
                Spacer(Modifier.height(12.dp))
                SearchField(q, { q = it }, "ابحث عن منتج…") { onSearch(q) }
            }
        }
        item {
            Text(
                c.tickerText.ifBlank { "🔥 عروض وخصومات ماركت أبو إسلام · أسعار مميزة وتخفيضات على منتجات مختارة · تابع أحدث العروض أولاً بأول 🔥" },
                modifier = Modifier.fillMaxWidth().background(Gold).basicMarquee(iterations = Int.MAX_VALUE)
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                color = Navy, fontWeight = FontWeight.ExtraBold, fontSize = 13.sp, maxLines = 1
            )
        }
        item { Hero(c, cats, onCategory, onAll) }
        item { SectionTitle("الأقسام", action = "عرض الكل", onAction = onAll) }
        item {
            LazyRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(cats, key = { it.id }) { cat ->
                    Column(Modifier.width(76.dp).clickable { onCategory(cat.id) }, horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(64.dp).clip(CircleShape).background(Color.White), Alignment.Center) {
                            if (cat.imageUrl != null) Img(cat.imageUrl, Modifier.fillMaxSize()) else Text(cat.icon, fontSize = 28.sp)
                        }
                        Text(cat.name, fontSize = 11.sp, textAlign = TextAlign.Center, maxLines = 2, color = Ink, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
        val offers = home?.offers.orEmpty()
        if (offers.isNotEmpty()) {
            item { SectionTitle("عروض اليوم", action = "المزيد", onAction = onOffers) }
            item { ProductRow(offers, vm, onProduct) }
        }
        val newest = home?.newest.orEmpty()
        if (newest.isNotEmpty()) {
            item { SectionTitle("وصل حديثاً") }
            item { ProductRow(newest, vm, onProduct) }
        }
        if (home != null && offers.isEmpty() && newest.isEmpty()) item { EmptyBox("🛒", "الكتالوج قيد الإعداد، ستظهر المنتجات هنا قريباً") }
        item {
            Column(Modifier.padding(16.dp).fillMaxWidth().background(Navy, RoundedCornerShape(16.dp)).padding(16.dp)) {
                Text("🚚 التوصيل", color = GoldLight, fontWeight = FontWeight.Bold)
                Text(c.deliveryNote, color = Color.White, fontSize = 13.sp)
                if (c.freeDeliveryMin > 0) Text("توصيل مجاني للطلبات فوق ${money(c.freeDeliveryMin)}", color = Gold, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun Hero(c: StoreConfig, cats: List<Category>, onCategory: (Int) -> Unit, onAll: () -> Unit) {
    val banners = c.banners
    if (banners.isNotEmpty()) {
        val pager = rememberPagerState { banners.size }
        LaunchedEffect(banners.size) { while (banners.size > 1) { delay(4500); pager.animateScrollToPage((pager.currentPage + 1) % banners.size) } }
        HorizontalPager(pager, Modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(18.dp)), pageSpacing = 8.dp) { i ->
            val b = banners[i]
            Box(Modifier.fillMaxWidth().height(170.dp).clickable { if (b.categoryId != null) onCategory(b.categoryId) else onAll() }) {
                Img(b.imageUrl, Modifier.fillMaxSize())
                Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Transparent, Color(0xCC0B1B33)))))
                Column(Modifier.align(Alignment.CenterEnd).padding(16.dp).widthIn(max = 220.dp)) {
                    Text(b.title, color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                    Text(b.subtitle, color = GoldLight, fontSize = 12.sp)
                }
            }
        }
    } else {
        Box(Modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(18.dp)).height(170.dp).background(Navy2)) {
            if (c.heroImageUrl != null) Img(c.heroImageUrl, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Transparent, Color(0xDD0B1B33)))))
            Column(Modifier.align(Alignment.CenterEnd).padding(18.dp).widthIn(max = 230.dp)) {
                Text(c.heroTitle, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold)
                Text(c.heroSubtitle, color = GoldLight, fontSize = 13.sp)
                Spacer(Modifier.height(10.dp))
                GoldButton("تصفح المنتجات", onClick = onAll)
            }
        }
    }
}

@Composable
private fun ProductRow(items: List<Product>, vm: AppViewModel, onProduct: (Int) -> Unit) {
    LazyRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        items(items, key = { it.id }) { p ->
            ProductCard(p, width = 160.dp, onOpen = { onProduct(p.id) }, onAdd = { p.units.firstOrNull()?.let { vm.addToCart(p, it, it.minQty) } })
        }
    }
}

@Composable
fun SearchField(value: String, onChange: (String) -> Unit, hint: String, onSearch: () -> Unit) {
    OutlinedTextField(value, onChange, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text(hint, color = Muted) },
        leadingIcon = { Icon(Icons.Filled.Search, null, tint = Navy) }, shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(focusedContainerColor = Color.White, unfocusedContainerColor = Color.White, focusedBorderColor = Gold, unfocusedBorderColor = Line),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { onSearch() }))
}

// ---------------- الأقسام ----------------
@Composable
fun CategoriesScreen(vm: AppViewModel, onCategory: (Int) -> Unit) {
    val cats by vm.categories.collectAsState()
    Column(Modifier.fillMaxSize()) {
        ScreenHeader("أقسام المتجر")
        LazyVerticalGrid(GridCells.Fixed(2), contentPadding = PaddingValues(12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(cats, key = { it.id }) { c ->
                Card(Modifier.clickable { onCategory(c.id) }, shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(72.dp).clip(CircleShape).background(OffWhite), Alignment.Center) {
                            if (c.imageUrl != null) Img(c.imageUrl, Modifier.fillMaxSize()) else Text(c.icon, fontSize = 34.sp)
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(c.name, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, color = Navy, minLines = 2, maxLines = 2)
                        Text("${c.productsCount} منتج", fontSize = 12.sp, color = Muted)
                    }
                }
            }
        }
    }
}

@Composable
fun ScreenHeader(title: String, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Row(Modifier.fillMaxWidth().background(Navy).padding(horizontal = 8.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "رجوع", tint = Color.White) } else Spacer(Modifier.width(12.dp))
        Text(title, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp, modifier = Modifier.weight(1f), maxLines = 1)
        actions()
    }
}

// ---------------- قائمة المنتجات (قسم / بحث / عروض) مع فلاتر وPagination ----------------
class ProductsVM(private val api: Api, val categoryId: Int?, initialQuery: String, val offers: Boolean) : ViewModel() {
    var items by mutableStateOf<List<Product>>(emptyList()); private set
    var loading by mutableStateOf(false); private set
    var error by mutableStateOf<String?>(null); private set
    var hasMore by mutableStateOf(true); private set
    var total by mutableIntStateOf(0); private set
    var query by mutableStateOf(initialQuery)
    var sort by mutableStateOf(if (offers) "discount" else "newest")
    var inStock by mutableStateOf(false)
    var minPrice by mutableStateOf("")
    var maxPrice by mutableStateOf("")
    private var page = 0
    private var job: Job? = null
    init { refresh() }
    fun refresh() { job?.cancel(); page = 0; items = emptyList(); hasMore = true; error = null; loading = false; loadMore() }
    fun loadMore() {
        if (loading || !hasMore) return
        loading = true; error = null
        job = viewModelScope.launch {
            try {
                val r = api.products(page + 1, categoryId, query, offers, sort, inStock, minPrice, maxPrice)
                items = items + r.items; page = r.page; hasMore = r.hasMore; total = r.total
            } catch (e: ApiException) { error = e.message } finally { loading = false }
        }
    }
}

@Composable
fun ProductsScreen(vm: AppViewModel, pvm: ProductsVM, title: String, onBack: (() -> Unit)?, onProduct: (Int) -> Unit) {
    var showFilters by remember { mutableStateOf(false) }
    val grid = rememberLazyGridState()
    val nearEnd by remember { derivedStateOf { val last = grid.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0; last >= grid.layoutInfo.totalItemsCount - 4 } }
    LaunchedEffect(nearEnd, pvm.items.size) { if (nearEnd && pvm.items.isNotEmpty()) pvm.loadMore() }
    Column(Modifier.fillMaxSize()) {
        ScreenHeader(title, onBack) { IconButton(onClick = { showFilters = true }) { Icon(Icons.Filled.Tune, "فلاتر", tint = Gold) } }
        Box(Modifier.background(Navy).padding(start = 12.dp, end = 12.dp, bottom = 12.dp)) {
            SearchField(pvm.query, { pvm.query = it }, "ابحث في المنتجات…") { pvm.refresh() }
        }
        when {
            pvm.error != null && pvm.items.isEmpty() -> ErrorBox(pvm.error!!) { pvm.refresh() }
            pvm.items.isEmpty() && pvm.loading -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = Gold) }
            pvm.items.isEmpty() -> EmptyBox("🔍", "لا توجد منتجات مطابقة")
            else -> LazyVerticalGrid(GridCells.Fixed(2), state = grid, contentPadding = PaddingValues(12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(pvm.items, key = { it.id }) { p -> ProductCard(p, onOpen = { onProduct(p.id) }, onAdd = { p.units.firstOrNull()?.let { vm.addToCart(p, it, it.minQty) } }) }
                if (pvm.loading) item(span = { GridItemSpan(2) }) { Box(Modifier.fillMaxWidth().padding(12.dp), Alignment.Center) { CircularProgressIndicator(color = Gold, modifier = Modifier.size(28.dp)) } }
                if (pvm.error != null) item(span = { GridItemSpan(2) }) { TextButton(onClick = { pvm.loadMore() }) { Text("تعذر التحميل، اضغط للمحاولة") } }
            }
        }
    }
    if (showFilters) FilterSheet(pvm) { showFilters = false }
}

@Composable
private fun FilterSheet(pvm: ProductsVM, onClose: () -> Unit) {
    var sort by remember { mutableStateOf(pvm.sort) }
    var stock by remember { mutableStateOf(pvm.inStock) }
    var min by remember { mutableStateOf(pvm.minPrice) }
    var max by remember { mutableStateOf(pvm.maxPrice) }
    ModalBottomSheet(onDismissRequest = onClose, containerColor = Color.White) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("ترتيب وفلاتر", style = MaterialTheme.typography.titleLarge, color = Navy)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("newest" to "الأحدث", "price_asc" to "الأرخص", "price_desc" to "الأغلى", "discount" to "أعلى خصم").forEach { (k, v) ->
                    FilterChip(selected = sort == k, onClick = { sort = k }, label = { Text(v, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = Gold, selectedLabelColor = Navy))
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) { Text("المتوفر فقط", Modifier.weight(1f)); Switch(stock, { stock = it }, colors = SwitchDefaults.colors(checkedTrackColor = Gold, checkedThumbColor = Navy)) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(min, { min = it }, Modifier.weight(1f), label = { Text("من سعر") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                OutlinedTextField(max, { max = it }, Modifier.weight(1f), label = { Text("إلى سعر") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GoldButton("تطبيق", Modifier.weight(1f)) { pvm.sort = sort; pvm.inStock = stock; pvm.minPrice = min; pvm.maxPrice = max; pvm.refresh(); onClose() }
                OutlinedButton(onClick = { pvm.sort = if (pvm.offers) "discount" else "newest"; pvm.inStock = false; pvm.minPrice = ""; pvm.maxPrice = ""; pvm.refresh(); onClose() }, modifier = Modifier.weight(1f).heightIn(min = 48.dp)) { Text("مسح الفلاتر") }
            }
        }
    }
}
