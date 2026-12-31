<?php
/**
 * Plugin Name: Hidden prices (AI Connect end to end test)
 * Description: Stands in for the plugins that hide a shop's prices, through the woocommerce_get_price_html filter they use. The Trail Runner Gloves ask a visitor who is not signed in to log in to see prices, and the Trail Runner Poles show no price to anyone. The Trail Runner Box shows the discount of a discount plugin, and the Trail Runner Club a discounted sign-up fee.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

/**
 * The price a product's page shows, hidden for the two products this plugin stands in for.
 *
 * @param string     $html    The price as WooCommerce writes it.
 * @param WC_Product $product The product.
 */
function aiconnect_e2e_hidden_price( string $html, WC_Product $product ): string {
	if ( 'trail-runner-poles' === $product->get_slug() ) {
		return '';
	}
	if ( 'trail-runner-gloves' === $product->get_slug() && ! is_user_logged_in() ) {
		return 'Log in to see prices';
	}
	// A discount plugin writes its discount as WooCommerce writes a sale, and the product keeps its own price of $50.00.
	if ( 'trail-runner-box' === $product->get_slug() ) {
		return wc_format_sale_price( 50, 40 );
	}
	// A subscription plugin writes a discounted sign-up fee after the price.
	if ( 'trail-runner-club' === $product->get_slug() ) {
		return $html . ' / month and a ' . wc_format_sale_price( 10, 5 ) . ' sign-up fee';
	}
	return $html;
}

add_filter( 'woocommerce_get_price_html', 'aiconnect_e2e_hidden_price', 10, 2 );
