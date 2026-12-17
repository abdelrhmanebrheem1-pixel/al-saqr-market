package com.alsaqr.market.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** تخزين محلي بسيط: الجلسة والسلة وآخر عنوان */
class Store(ctx: Context) {
    private val p = ctx.getSharedPreferences("sqr", Context.MODE_PRIVATE)
    var token: String?
        get() = p.getString("token", null)
        set(v) { p.edit().putString("token", v).apply() }
    var user: User?
        get() = p.getString("user", null)?.let { runCatching { val o = JSONObject(it); User(o.getInt("id"), o.getString("name"), o.getString("phone"), o.getString("role")) }.getOrNull() }
        set(v) { p.edit().putString("user", v?.let { JSONObject().put("id", it.id).put("name", it.name).put("phone", it.phone).put("role", it.role).toString() }).apply() }
    var address: String
        get() = p.getString("address", "") ?: ""
        set(v) { p.edit().putString("address", v).apply() }
    var cart: List<CartLine>
        get() = runCatching { val a = JSONArray(p.getString("cart", "[]")); (0 until a.length()).map { CartLine.fromJson(a.getJSONObject(it)) } }.getOrDefault(emptyList())
        set(v) { p.edit().putString("cart", JSONArray().apply { v.forEach { put(it.toJson()) } }.toString()).apply() }
}
