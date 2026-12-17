@file:OptIn(ExperimentalMaterial3Api::class)

package com.alsaqr.market.ui

import android.net.Uri
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument

private data class Tab(val route: String, val label: String, val icon: ImageVector)
private val TABS = listOf(Tab("home", "الرئيسية", Icons.Filled.Home), Tab("categories", "الأقسام", Icons.Filled.GridView), Tab("offers", "العروض", Icons.Filled.LocalOffer), Tab("cart", "السلة", Icons.Filled.ShoppingCart), Tab("account", "حسابي", Icons.Filled.Person))

@Composable
fun AppRoot(vm: AppViewModel) {
    val nav = rememberNavController()
    val snack = remember { SnackbarHostState() }
    val cart by vm.cart.collectAsState()
    val route = nav.currentBackStackEntryAsState().value?.destination?.route
    LaunchedEffect(Unit) { vm.messages.collect { snack.showSnackbar(it) } }
    fun tab(r: String) = nav.navigate(r) { popUpTo("home") { saveState = true }; launchSingleTop = true; restoreState = true }
    fun products(cat: Int? = null, q: String = "") = nav.navigate("products?cat=${cat ?: -1}&q=${Uri.encode(q)}")

    Scaffold(
        containerColor = OffWhite,
        snackbarHost = { SnackbarHost(snack) },
        bottomBar = {
            if (route in TABS.map { it.route }) NavigationBar(containerColor = Color.White) {
                TABS.forEach { t ->
                    NavigationBarItem(selected = route == t.route, onClick = { tab(t.route) }, label = { Text(t.label) },
                        icon = { if (t.route == "cart" && cart.isNotEmpty()) BadgedBox(badge = { Badge(containerColor = Gold, contentColor = Navy) { Text("${cart.size}") } }) { Icon(t.icon, t.label) } else Icon(t.icon, t.label) },
                        colors = NavigationBarItemDefaults.colors(selectedIconColor = Navy, selectedTextColor = Navy, indicatorColor = GoldLight, unselectedIconColor = Muted, unselectedTextColor = Muted))
                }
            }
        },
    ) { pad ->
        NavHost(nav, startDestination = "splash", modifier = Modifier.padding(pad)) {
            composable("splash") { SplashScreen(vm) { nav.navigate("home") { popUpTo("splash") { inclusive = true } } } }
            composable("home") { HomeScreen(vm, onSearch = { products(q = it) }, onCategory = { products(cat = it) }, onOffers = { tab("offers") }, onProduct = { nav.navigate("product/$it") }, onAll = { products() }) }
            composable("categories") { CategoriesScreen(vm) { products(cat = it) } }
            composable("offers") {
                val p = viewModel<ProductsVM>(key = "offers", factory = viewModelFactory { initializer { ProductsVM(vm.api, null, "", true) } })
                ProductsScreen(vm, p, "العروض والخصومات", null) { nav.navigate("product/$it") }
            }
            composable("products?cat={cat}&q={q}", arguments = listOf(navArgument("cat") { type = NavType.IntType; defaultValue = -1 }, navArgument("q") { type = NavType.StringType; defaultValue = "" })) { e ->
                val cat = e.arguments?.getInt("cat") ?: -1; val q = e.arguments?.getString("q") ?: ""
                val p = viewModel<ProductsVM>(key = "p$cat|$q", factory = viewModelFactory { initializer { ProductsVM(vm.api, cat.takeIf { it > 0 }, q, false) } })
                val title = vm.categories.value.firstOrNull { it.id == cat }?.name ?: if (q.isNotBlank()) "نتائج البحث" else "كل المنتجات"
                ProductsScreen(vm, p, title, { nav.popBackStack() }) { nav.navigate("product/$it") }
            }
            composable("product/{id}", arguments = listOf(navArgument("id") { type = NavType.IntType })) { e ->
                ProductDetailScreen(vm, e.arguments!!.getInt("id"), onBack = { nav.popBackStack() }, onCart = { tab("cart") })
            }
            composable("cart") { CartScreen(vm, onProduct = { nav.navigate("product/$it") }, onCheckout = { if (vm.user == null) nav.navigate("auth?redirect=checkout") else nav.navigate("checkout") }, onShop = { products() }) }
            composable("auth?redirect={redirect}", arguments = listOf(navArgument("redirect") { type = NavType.StringType; defaultValue = "" })) { e ->
                val redirect = e.arguments?.getString("redirect") ?: ""
                AuthScreen(vm, onBack = { nav.popBackStack() }) {
                    if (redirect == "checkout") nav.navigate("checkout") { popUpTo("auth?redirect={redirect}") { inclusive = true } } else nav.popBackStack()
                }
            }
            composable("checkout") { CheckoutScreen(vm, onBack = { nav.popBackStack() }) { o -> nav.navigate("order/${o.orderNo}?new=true") { popUpTo("cart") { inclusive = true } } } }
            composable("orders") { OrdersScreen(vm, onBack = { nav.popBackStack() }) { nav.navigate("order/$it?new=false") } }
            composable("order/{no}?new={new}", arguments = listOf(navArgument("no") { type = NavType.StringType }, navArgument("new") { type = NavType.BoolType; defaultValue = false })) { e ->
                OrderDetailScreen(vm, e.arguments!!.getString("no")!!, e.arguments!!.getBoolean("new"), onBack = { if (!nav.popBackStack()) tab("home") })
            }
            composable("account") { AccountScreen(vm, onLogin = { nav.navigate("auth?redirect=") }, onOrders = { nav.navigate("orders") }) }
        }
    }
}
