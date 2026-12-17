package com.alsaqr.market.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.alsaqr.market.data.*
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

data class HomeData(val offers: List<Product>, val newest: List<Product>)

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val store = Store(app)
    private val _session = MutableStateFlow(store.token?.let { t -> store.user?.let { t to it } })
    val session: StateFlow<Pair<String, User>?> = _session
    val api = Api { _session.value?.first }

    private val _config = MutableStateFlow<StoreConfig?>(null)
    val config: StateFlow<StoreConfig?> = _config
    private val _categories = MutableStateFlow<List<Category>>(emptyList())
    val categories: StateFlow<List<Category>> = _categories
    private val _home = MutableStateFlow<HomeData?>(null)
    val home: StateFlow<HomeData?> = _home
    private val _bootError = MutableStateFlow<String?>(null)
    val bootError: StateFlow<String?> = _bootError
    private val _cart = MutableStateFlow(store.cart)
    val cart: StateFlow<List<CartLine>> = _cart
    val messages = MutableSharedFlow<String>(extraBufferCapacity = 8)

    val user get() = _session.value?.second
    val lastAddress get() = store.address

    init { boot() }

    fun boot() {
        _bootError.value = null
        viewModelScope.launch {
            try {
                coroutineScope {
                    val c = async { api.config() }
                    val cats = async { api.categories() }
                    val offers = async { api.products(1, offers = true, sort = "discount", limit = 10) }
                    val newest = async { api.products(1, sort = "newest", limit = 10) }
                    _config.value = c.await(); _categories.value = cats.await()
                    _home.value = HomeData(offers.await().items, newest.await().items)
                }
                if (_session.value != null) {
                    try { val u = api.me(); store.user = u; _session.value = _session.value!!.first to u }
                    catch (e: ApiException) { if (e.code == 401) logout() }
                }
            } catch (e: ApiException) { _bootError.value = e.message }
        }
    }

    fun refreshHome() = viewModelScope.launch {
        try {
            coroutineScope {
                val o = async { api.products(1, offers = true, sort = "discount", limit = 10) }
                val n = async { api.products(1, sort = "newest", limit = 10) }
                _home.value = HomeData(o.await().items, n.await().items)
                _categories.value = api.categories()
            }
        } catch (_: ApiException) {}
    }

    // ---- الحساب ----
    suspend fun login(phone: String, password: String) = setSession(api.login(phone, password))
    suspend fun register(name: String, phone: String, password: String) = setSession(api.register(name, phone, password))
    private fun setSession(r: Pair<String, User>) { store.token = r.first; store.user = r.second; _session.value = r }
    fun logout() { store.token = null; store.user = null; _session.value = null }

    // ---- السلة ----
    private fun saveCart(l: List<CartLine>) { _cart.value = l; store.cart = l }
    fun addToCart(p: Product, u: SaleUnit, qty: Double) {
        if (!p.inStock || !u.available) { messages.tryEmit("المنتج غير متوفر حالياً"); return }
        val cur = _cart.value
        val ex = cur.firstOrNull { it.unitId == u.id }
        val line = CartLine(p.id, u.id, p.name, p.imageUrl, u.label, u.price, u.step, u.minQty, u.maxQty, qty)
        if (ex == null) saveCart(cur + line.copy(qty = u.clamp(qty)))
        else saveCart(cur.map { if (it.unitId == u.id) line.copy(qty = line.clamp(it.qty + qty)) else it })
        messages.tryEmit("تمت الإضافة إلى السلة")
    }
    fun setQty(unitId: Int, qty: Double) = saveCart(_cart.value.map { if (it.unitId == unitId) it.copy(qty = it.clamp(qty)) else it })
    fun remove(unitId: Int) = saveCart(_cart.value.filterNot { it.unitId == unitId })
    fun clearCart() = saveCart(emptyList())
    val subtotal get() = round2(_cart.value.sumOf { it.total })

    /** تحديث أسعار وتوفر عناصر السلة من الخادم */
    fun refreshCart() = viewModelScope.launch {
        val lines = _cart.value
        if (lines.isEmpty()) return@launch
        try {
            val fresh = lines.map { it.productId }.distinct().map { id -> async { id to runCatching { api.product(id) }.getOrNull() } }.awaitAll().toMap()
            val out = lines.mapNotNull { l ->
                val p = fresh[l.productId]
                val u = p?.units?.firstOrNull { it.id == l.unitId }
                if (p == null || u == null) null
                else l.copy(unitPrice = u.price, step = u.step, minQty = u.minQty, maxQty = u.maxQty, name = p.name, imageUrl = p.imageUrl,
                    qty = if (u.available) l.copy(step = u.step, minQty = u.minQty, maxQty = u.maxQty).clamp(l.qty) else l.qty, available = u.available && p.inStock)
            }
            if (out.size < lines.size) messages.tryEmit("تمت إزالة منتجات لم تعد متاحة من السلة")
            saveCart(out)
        } catch (_: Exception) {}
    }

    suspend fun placeOrder(name: String, phone: String, address: String, notes: String): Order {
        val o = api.createOrder(name, phone, address, notes, _cart.value)
        store.address = address
        clearCart()
        return o
    }
}
