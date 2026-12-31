package com.alsaqr.market.data

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.roundToInt

private fun JSONObject.str(k: String): String? = if (isNull(k)) null else optString(k).ifEmpty { null }
private fun <T> JSONArray?.map(f: (JSONObject) -> T): List<T> = if (this == null) emptyList() else (0 until length()).map { f(getJSONObject(it)) }

fun round2(v: Double) = Math.round(v * 100.0) / 100.0

data class SaleUnit(
    val id: Int, val label: String, val kind: String, val factor: Double, val step: Double,
    val minQty: Double, val price: Double, val oldPrice: Double?, val maxQty: Double,
) {
    val available get() = maxQty >= minQty
    fun clamp(q: Double): Double {
        val snapped = (q / step).roundToInt() * step
        return (Math.round(snapped.coerceIn(minQty, max(maxQty, minQty)) * 1000.0) / 1000.0)
    }
}

data class Product(
    val id: Int, val name: String, val description: String, val categoryId: Int, val categoryName: String,
    val imageUrl: String?, val baseUnit: String, val stock: Double, val inStock: Boolean,
    val discountPercent: Int, val units: List<SaleUnit>,
) {
    val price get() = units.firstOrNull()?.price ?: 0.0
    val oldPrice get() = units.firstOrNull()?.oldPrice
}

data class Category(val id: Int, val name: String, val icon: String, val imageUrl: String?, val productsCount: Int)
data class Banner(val id: Int, val title: String, val subtitle: String, val imageUrl: String?, val categoryId: Int?)
data class StoreConfig(
    val storeName: String, val tagline: String, val about: String, val logoUrl: String?,
    val heroTitle: String, val heroSubtitle: String, val heroImageUrl: String?,
    val whatsapp: String, val phone: String, val address: String, val deliveryNote: String,
    val deliveryFee: Double, val freeDeliveryMin: Double, val minOrder: Double, val banners: List<Banner>, val tickerText: String = "",
) {
    fun feeFor(subtotal: Double) = if (freeDeliveryMin > 0 && subtotal >= freeDeliveryMin) 0.0 else deliveryFee
}

data class User(val id: Int, val name: String, val phone: String, val role: String)
data class OrderItem(val name: String, val unitLabel: String, val qty: Double, val unitPrice: Double, val lineTotal: Double)
data class Order(
    val orderNo: String, val status: String, val customerName: String, val phone: String, val address: String, val notes: String,
    val subtotal: Double, val deliveryFee: Double, val total: Double, val createdAt: String, val itemsCount: Int,
    val items: List<OrderItem>, val history: List<Pair<String, String>>,
)
data class Paged<T>(val items: List<T>, val page: Int, val hasMore: Boolean, val total: Int)

data class CartLine(
    val productId: Int, val unitId: Int, val name: String, val imageUrl: String?, val unitLabel: String,
    val unitPrice: Double, val step: Double, val minQty: Double, val maxQty: Double, val qty: Double, val available: Boolean = true,
) {
    val total get() = round2(unitPrice * qty)
    fun clamp(q: Double) = (Math.round(((q / step).roundToInt() * step).coerceIn(minQty, max(maxQty, minQty)) * 1000.0) / 1000.0)
    fun toJson() = JSONObject().put("p", productId).put("u", unitId).put("n", name).put("i", imageUrl ?: JSONObject.NULL).put("l", unitLabel)
        .put("pr", unitPrice).put("s", step).put("mn", minQty).put("mx", maxQty).put("q", qty)
    companion object {
        fun fromJson(o: JSONObject) = CartLine(o.getInt("p"), o.getInt("u"), o.getString("n"), o.str("i"), o.getString("l"), o.getDouble("pr"), o.getDouble("s"), o.getDouble("mn"), o.getDouble("mx"), o.getDouble("q"))
    }
}

class Parser(private val base: String) {
    private fun abs(u: String?) = u?.let { if (it.startsWith("http")) it else base + it }
    fun unit(o: JSONObject) = SaleUnit(o.getInt("id"), o.getString("label"), o.getString("kind"), o.getDouble("factor"), o.getDouble("step"), o.getDouble("min_qty"), o.getDouble("price"), if (o.isNull("old_price")) null else o.getDouble("old_price"), o.getDouble("max_qty"))
    fun product(o: JSONObject) = Product(o.getInt("id"), o.getString("name"), o.optString("description"), o.getInt("category_id"), o.optString("category_name"), abs(o.str("image_url")), o.getString("base_unit"), o.getDouble("stock"), o.getBoolean("in_stock"), o.getInt("discount_percent"), o.getJSONArray("units").map { unit(it) })
    fun category(o: JSONObject) = Category(o.getInt("id"), o.getString("name"), o.optString("icon", "🛒"), abs(o.str("image_url")), o.optInt("products_count"))
    fun user(o: JSONObject) = User(o.getInt("id"), o.getString("name"), o.getString("phone"), o.getString("role"))
    fun config(o: JSONObject): StoreConfig {
        val h = o.getJSONObject("hero")
        return StoreConfig(o.optString("store_name"), o.optString("tagline"), o.optString("about"), abs(o.str("logo_url")), h.optString("title"), h.optString("subtitle"), abs(h.str("image_url")),
            o.optString("whatsapp_number"), o.optString("phone"), o.optString("address"), o.optString("delivery_note"), o.optDouble("delivery_fee", 0.0), o.optDouble("free_delivery_min", 0.0), o.optDouble("min_order", 0.0),
            o.optJSONArray("banners").map { b -> Banner(b.getInt("id"), b.optString("title"), b.optString("subtitle"), abs(b.str("image_url")), if (b.isNull("category_id")) null else b.getInt("category_id")) }, o.optString("offer_ticker_text"))
    }
    fun order(o: JSONObject) = Order(o.getString("order_no"), o.getString("status"), o.optString("customer_name"), o.optString("phone"), o.optString("address"), o.optString("notes"),
        o.getDouble("subtotal"), o.getDouble("delivery_fee"), o.getDouble("total"), o.optString("created_at"), o.optInt("items_count"),
        o.optJSONArray("items").map { i -> OrderItem(i.getString("name"), i.getString("unit_label"), i.getDouble("qty"), i.getDouble("unit_price"), i.getDouble("line_total")) },
        o.optJSONArray("history").map { h -> h.getString("status") to h.getString("created_at") })
    fun <T> paged(o: JSONObject, f: (JSONObject) -> T) = Paged(o.getJSONArray("items").map(f), o.getInt("page"), o.getBoolean("has_more"), o.getInt("total"))
}
