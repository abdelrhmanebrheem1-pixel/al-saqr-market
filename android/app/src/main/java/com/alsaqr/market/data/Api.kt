package com.alsaqr.market.data

import com.alsaqr.market.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(message: String, val code: Int = 0) : Exception(message)

class Api(private val token: () -> String?) {
    private val base = BuildConfig.API_BASE_URL
    val parser = Parser(base)
    private val client = OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()

    private suspend fun call(method: String, path: String, body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        val rb = Request.Builder().url(base + path)
        token()?.let { rb.header("Authorization", "Bearer $it") }
        val payload = body?.toString()?.toRequestBody("application/json; charset=utf-8".toMediaType())
        rb.method(method, payload ?: if (method == "GET") null else "".toRequestBody())
        try {
            client.newCall(rb.build()).execute().use { r ->
                val text = r.body?.string().orEmpty()
                val json = try { JSONObject(text) } catch (e: Exception) { JSONObject() }
                if (!r.isSuccessful) throw ApiException(json.optString("error", "حدث خطأ (${r.code})"), r.code)
                json
            }
        } catch (e: IOException) {
            throw ApiException("تعذر الاتصال بالخادم، تحقق من الإنترنت")
        } catch (e: IllegalArgumentException) {
            throw ApiException("إعدادات رابط الخادم غير صحيحة")
        }
    }

    suspend fun config() = parser.config(call("GET", "/api/config"))
    suspend fun categories() = call("GET", "/api/categories").getJSONArray("items").let { a -> (0 until a.length()).map { parser.category(a.getJSONObject(it)) } }
    suspend fun product(id: Int) = parser.product(call("GET", "/api/products/$id").getJSONObject("product"))
    suspend fun products(page: Int, category: Int? = null, q: String = "", offers: Boolean = false, sort: String = "newest",
                         inStock: Boolean = false, minPrice: String = "", maxPrice: String = "", limit: Int = 20): Paged<Product> {
        val sb = StringBuilder("/api/products?page=$page&limit=$limit&sort=$sort")
        if (category != null) sb.append("&category=$category")
        if (q.isNotBlank()) sb.append("&q=").append(java.net.URLEncoder.encode(q.trim(), "UTF-8"))
        if (offers) sb.append("&offers=1")
        if (inStock) sb.append("&in_stock=1")
        if (minPrice.toDoubleOrNull() != null) sb.append("&min_price=$minPrice")
        if (maxPrice.toDoubleOrNull() != null) sb.append("&max_price=$maxPrice")
        return parser.paged(call("GET", sb.toString()), parser::product)
    }
    suspend fun login(phone: String, password: String): Pair<String, User> {
        val r = call("POST", "/api/auth/login", JSONObject().put("phone", phone).put("password", password))
        return r.getString("token") to parser.user(r.getJSONObject("user"))
    }
    suspend fun register(name: String, phone: String, password: String): Pair<String, User> {
        val r = call("POST", "/api/auth/register", JSONObject().put("name", name).put("phone", phone).put("password", password))
        return r.getString("token") to parser.user(r.getJSONObject("user"))
    }
    suspend fun me() = parser.user(call("GET", "/api/me").getJSONObject("user"))
    suspend fun createOrder(name: String, phone: String, address: String, notes: String, lines: List<CartLine>): Order {
        val items = JSONArray(); lines.forEach { items.put(JSONObject().put("unit_id", it.unitId).put("qty", it.qty)) }
        val r = call("POST", "/api/orders", JSONObject().put("name", name).put("phone", phone).put("address", address).put("notes", notes).put("items", items))
        return parser.order(r.getJSONObject("order"))
    }
    suspend fun orders(page: Int) = parser.paged(call("GET", "/api/orders?page=$page&limit=15"), parser::order)
    suspend fun order(no: String) = parser.order(call("GET", "/api/orders/$no").getJSONObject("order"))
    suspend fun cancelOrder(no: String) = parser.order(call("POST", "/api/orders/$no/cancel").getJSONObject("order"))
}
