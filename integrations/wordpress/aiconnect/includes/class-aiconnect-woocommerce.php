<?php
/**
 * The price and stock of a WooCommerce product, as its page shows them, for the product's entry in the MCP tools.
 * WooCommerce keeps both in product meta and its templates print them outside the content, so without them the
 * tools find a product and cannot tell a shopper what it costs or whether it is in stock. A field carries only what
 * the product's page shows to the same requester, read through the filters WooCommerce's own templates run, so a
 * plugin that hides prices from visitors who are not signed in, or a shop that hides its stock quantity, hides them
 * from the tools too. The tools' requests carry no REST nonce, so WordPress runs them with no user signed in, even
 * when the visitor's browser sends the cookie of a signed in user. A site without WooCommerce gets nothing from this
 * class, even for a post type of its own named product.
 *
 * A variable product, such as a shirt in several sizes, also gives its variations when it is read in full, each with
 * its attributes and the price and stock the page shows once a shopper has chosen them.
 *
 * A product also gives the SKU its page shows, and a search finds it by that number, which WooCommerce keeps outside
 * the text WordPress searches.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

final class AIConnect_WooCommerce {

	// WooCommerce's stock statuses in the words its product page uses. A status another plugin adds keeps its name.
	const STOCK_STATUSES = array(
		'instock'     => 'in stock',
		'outofstock'  => 'out of stock',
		'onbackorder' => 'on backorder',
	);

	// How many variations a product gives at most. A product with more says how many it has.
	const MAX_VARIATIONS = 50;

	// How many words of a query are looked up as a SKU at most. Each one is a query to the database.
	const MAX_SKUS = 8;

	/**
	 * The ids of the products whose SKU, or the SKU of one of their variations, a query names: the whole query, or one
	 * of its words that holds a digit, as in "headlamp TR-4471-B". A word without a digit counts only as the whole
	 * query, so a shop whose cap has the SKU "cap" does not put it first in every search for a cap. Nothing for a shop
	 * that turned SKUs off, whose pages show none.
	 *
	 * @param string $query The visitor's model's query.
	 */
	public static function ids_by_sku( string $query ): array {
		if ( ! function_exists( 'wc_get_product_id_by_sku' ) || ! wc_product_sku_enabled() ) {
			return array();
		}
		$words = preg_split( '/[\s,;:?!"()#]+/u', $query, -1, PREG_SPLIT_NO_EMPTY );
		$words = preg_grep( '/\d/', false === $words ? array() : $words );
		$ids   = array();
		foreach ( array_slice( array_unique( array( $query, ...$words ) ), 0, 1 + self::MAX_SKUS ) as $sku ) {
			$product = wc_get_product( wc_get_product_id_by_sku( $sku ) );
			if ( $product instanceof WC_Product_Variation ) {
				// A variation has no page of its own, so its product is the match. One the shop disabled is not offered.
				$ids[] = 'publish' === $product->get_status() ? $product->get_parent_id() : 0;
			} elseif ( $product ) {
				$ids[] = $product->get_id();
			}
		}
		return array_values( array_unique( array_filter( $ids ) ) );
	}

	/**
	 * The product's SKU when it has one, its price in the shop's currency and format, its regular and sale price when its page shows the
	 * sale, its stock status, and its stock quantity when its page shows it. Nothing for a post that is not a
	 * WooCommerce product.
	 *
	 * @param WP_Post $post The loop's current post.
	 */
	public static function product_fields( WP_Post $post ): array {
		$product = self::product( $post );
		if ( ! $product ) {
			return array();
		}
		return self::sku( $product->get_sku() ) + self::price( $product, $product->get_price_html() ) + self::stock( $product );
	}

	/**
	 * The variations a variable product's page offers, in the shop's order, each with its attributes, price and
	 * stock. WooCommerce leaves out the ones it hides: disabled, without a price, or out of stock in a shop that hides
	 * those. Nothing for any other post.
	 *
	 * @param WP_Post $post The loop's current post.
	 */
	public static function variation_fields( WP_Post $post ): array {
		$product = self::product( $post );
		if ( ! $product instanceof WC_Product_Variable ) {
			return array();
		}
		$offered = $product->get_available_variations( 'objects' );
		if ( ! $offered ) {
			return array();
		}
		$fields = count( $offered ) > self::MAX_VARIATIONS ? array( 'variations_total' => count( $offered ) ) : array();
		$listed = array_slice( $offered, 0, self::MAX_VARIATIONS );
		$read   = fn( WC_Product_Variation $variation ) => self::variation( $product, $variation );
		return $fields + array( 'variations' => array_values( array_filter( array_map( $read, $listed ) ) ) );
	}

	/**
	 * What the description of search_posts adds on a shop, so the visitor's model searches for a number it is given.
	 */
	public static function sku_note(): string {
		if ( ! function_exists( 'wc_product_sku_enabled' ) || ! wc_product_sku_enabled() ) {
			return '';
		}
		return ' A query that holds the whole SKU of a product, or of one of its variations, gives that product first.';
	}

	/**
	 * What the description of get_post adds on a shop, so the visitor's model knows where a size or a color is.
	 */
	public static function variations_note(): string {
		if ( ! function_exists( 'wc_get_product' ) ) {
			return '';
		}
		return ' A product with choices, such as a size or a color, also gives variations: the combinations the shop offers, each with its attributes, SKU, price and stock. A combination that is not listed is not offered, unless variations_total says that the product has more than the list.';
	}

	private static function product( WP_Post $post ): ?WC_Product {
		$product = 'product' === $post->post_type && function_exists( 'wc_get_product' ) ? wc_get_product( $post ) : null;
		if ( ! $product ) {
			return null;
		}
		self::ensure_customer();
		return $product;
	}

	/**
	 * One variation, read from the data WooCommerce puts in the product's page for it, with the filters of the
	 * plugins that change it. The page leaves the variation's price out when every variation costs the same, since the
	 * product's own price already shows it. Nothing for a variation a plugin takes out of the page.
	 *
	 * @param WC_Product_Variable  $product   The variable product.
	 * @param WC_Product_Variation $variation The variation.
	 */
	private static function variation( WC_Product_Variable $product, WC_Product_Variation $variation ): array {
		$shown = $product->get_available_variation( $variation );
		if ( ! $shown ) {
			return array();
		}
		$price_html = $shown['price_html'] ?? '';
		$attributes = array();
		foreach ( array_keys( $variation->get_attributes() ) as $name ) {
			$value = self::text( $variation->get_attribute( $name ) );
			// A variation made for any value of an attribute holds an empty one.
			$attributes[ self::text( wc_attribute_label( $name, $product ) ) ] = '' === $value ? 'any' : $value;
		}
		return array( 'attributes' => $attributes )
			+ self::sku( $shown['sku'] ?? '' )
			+ self::price( $variation, '' === $price_html ? $product->get_price_html() : $price_html )
			+ self::stock( $variation );
	}

	/**
	 * The SKU field, for a product or a variation that has one, in a shop whose pages show SKUs.
	 *
	 * @param string $sku The SKU.
	 */
	private static function sku( string $sku ): array {
		return '' !== $sku && wc_product_sku_enabled() ? array( 'sku' => $sku ) : array();
	}

	/**
	 * WooCommerce sets up its customer on a page and not on a REST request, and taxes a product for no address at all
	 * without one, so a shop that locates its visitors showed a price with tax on the page and gave the tools the price
	 * without it. The customer gets the location WooCommerce gives a new visitor. It is not read from the session, since
	 * wc_load_cart() ends the session of a signed in shopper on a request that WordPress runs with no user.
	 */
	private static function ensure_customer(): void {
		if ( WC()->customer ) {
			return;
		}
		$location = wc_get_customer_default_location();
		$customer = new WC_Customer();
		$customer->set_billing_location( $location['country'], $location['state'] );
		$customer->set_shipping_location( $location['country'], $location['state'] );
		WC()->customer = $customer;
	}

	/**
	 * The price fields, each given only when the price the product's page shows holds its amount. get_price_html()
	 * runs the filters a plugin uses to hide a price or to ask the visitor to log in, so a page that shows no amount
	 * gives no price, and a page that does not strike the regular price through gives no sale.
	 *
	 * @param WC_Product $product The product, or one of its variations.
	 * @param string     $html    The price as the page shows it.
	 */
	private static function price( WC_Product $product, string $html ): array {
		list( $prices, $regular ) = self::shown_prices( $product );
		if ( ! $prices ) {
			return array();
		}
		$page = self::text( $html );
		$low  = self::money( min( $prices ) );
		$high = self::money( max( $prices ) );
		if ( ! self::shows( $page, $low ) || ! self::shows( $page, $high ) ) {
			return array();
		}
		$shown  = $low === $high ? $low : sprintf( '%s to %s', $low, $high );
		$fields = array( 'price' => $shown );
		$was    = $regular ? self::money( max( $regular ) ) : '';
		// The page strikes the regular price through only when it shows one price and one regular price.
		$sale = $low === $high && $regular && min( $regular ) === max( $regular ) && $product->is_on_sale();
		if ( $sale && self::shows( $page, $was ) ) {
			$fields['regular_price'] = $was;
			$fields['sale_price']    = $shown;
		}
		return $fields + array( 'currency' => get_woocommerce_currency() );
	}

	/**
	 * The prices the product's page shows, with or without taxes as the shop displays them: those of the
	 * variations of a variable product, of the children of a grouped product, or the product's own. The filters
	 * of pricing plugins apply, so the prices are those the page shows the same requester.
	 *
	 * @param WC_Product $product The product.
	 * @return array The current prices, then the regular prices, each a list of numbers.
	 */
	private static function shown_prices( WC_Product $product ): array {
		if ( $product instanceof WC_Product_Variable ) {
			$prices = $product->get_variation_prices( true );
			return array( array_map( 'floatval', $prices['price'] ), array_map( 'floatval', $prices['regular_price'] ) );
		}
		if ( $product instanceof WC_Product_Grouped ) {
			// A grouped product's page shows the range of its visible children's prices, and never a sale.
			$children = array_map( 'wc_get_product', $product->get_children() );
			$prices   = array();
			foreach ( array_filter( $children, 'wc_products_array_filter_visible_grouped' ) as $child ) {
				if ( '' !== $child->get_price() ) {
					$prices[] = (float) wc_get_price_to_display( $child );
				}
			}
			return array( $prices, array() );
		}
		if ( '' === $product->get_price() ) {
			return array( array(), array() );
		}
		return array(
			array( (float) wc_get_price_to_display( $product ) ),
			array( (float) wc_get_price_to_display( $product, array( 'price' => $product->get_regular_price() ) ) ),
		);
	}

	/**
	 * The stock the product's page shows. Its status, when the page has a stock line, or when the product is in stock
	 * and WooCommerce has nothing to say of it, as for a product whose stock the shop does not track, whose page
	 * offers it for sale. Its quantity, when the stock line shows it: WooCommerce writes the quantity in that line as
	 * the shop's stock display setting says, always, only at or below the low stock threshold, or never.
	 *
	 * @param WC_Product $product The product.
	 */
	private static function stock( WC_Product $product ): array {
		$status = $product->get_stock_status();
		$line   = self::text( wc_get_stock_html( $product ) );
		$silent = '' === ( $product->get_availability()['availability'] ?? '' );
		if ( '' === $line && ! ( $silent && 'instock' === $status ) ) {
			return array();
		}
		$fields   = array( 'stock_status' => self::STOCK_STATUSES[ $status ] ?? $status );
		$quantity = $product->managing_stock() ? $product->get_stock_quantity() : null;
		if ( null === $quantity || ! self::shows( $line, (string) wc_format_stock_quantity_for_display( $quantity, $product ) ) ) {
			return $fields;
		}
		return $fields + array( 'stock_quantity' => $quantity );
	}

	/**
	 * Whether a text shows an amount or a quantity as a number of its own, so that 5,00 € is not read in 15,00 €.
	 *
	 * @param string $text The text the page shows.
	 * @param string $part The amount or quantity as the shop writes it.
	 */
	private static function shows( string $text, string $part ): bool {
		return '' !== $part && 1 === preg_match( '/(?<![\d.,])' . preg_quote( $part, '/' ) . '(?!\d)/u', $text );
	}

	/**
	 * An amount as the shop writes it, such as $89.00 or 89,00 €, as plain text.
	 *
	 * @param float $amount The amount.
	 */
	private static function money( float $amount ): string {
		return self::text( wc_price( $amount ) );
	}

	/**
	 * WooCommerce's markup as plain text: wc_price() writes the currency symbol as an HTML entity, and a
	 * non-breaking space between the amount and a symbol after it.
	 *
	 * @param string $html The markup.
	 */
	private static function text( string $html ): string {
		$text = html_entity_decode( wp_strip_all_tags( $html ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		return trim( preg_replace( '/\s+/u', ' ', $text ) ?? $text );
	}
}
