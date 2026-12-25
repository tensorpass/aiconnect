<?php
/**
 * The <a href> links of a post's shown content, for get_post. plain_text() drops every href with the tag, and the
 * answer guard accepts an address only when a tool result gives it as a whole field, so a Calendly button or a
 * tel:/mailto: link would never reach the visitor without this list beside content.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

final class AIConnect_Content_Links {

	// How many links get_post keeps from one page. A booking or contact button is usually among the first.
	const MAX_LINKS = 20;

	/**
	 * The page's links as whole fields: each with text and url (http, https, mailto or tel), and email for a
	 * mailto: link. Relative addresses become absolute against the post; javascript, data and a lone fragment are
	 * left out. At most MAX_LINKS, each url once.
	 *
	 * @param string $html     The post's content as its page shows it.
	 * @param string $base_url The post's permalink, used to resolve relative hrefs.
	 */
	public static function from_html( string $html, string $base_url ): array {
		$clean = strip_shortcodes( $html );
		if ( ! preg_match_all( '/<a\b[^>]*\bhref\s*=\s*(["\'])(.*?)\1[^>]*>(.*?)<\/a>/is', $clean, $matches, PREG_SET_ORDER ) ) {
			return array();
		}
		$links = array();
		$seen  = array();
		foreach ( $matches as $match ) {
			$url = self::safe_url( $match[2], $base_url );
			if ( null === $url || isset( $seen[ $url ] ) ) {
				continue;
			}
			$seen[ $url ] = true;
			$link         = array(
				'text' => self::link_text( $match[3] ),
				'url'  => $url,
			);
			$email        = self::mailto_address( $url );
			if ( null !== $email ) {
				$link['email'] = $email;
			}
			$links[] = $link;
			if ( count( $links ) >= self::MAX_LINKS ) {
				break;
			}
		}
		return $links;
	}

	/**
	 * The visible words inside an <a>, without nested tags.
	 *
	 * @param string $inner The markup between the opening and closing <a> tags.
	 */
	private static function link_text( string $inner ): string {
		$decoded = html_entity_decode( wp_strip_all_tags( $inner ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
		return trim( preg_replace( '/\s+/u', ' ', $decoded ) ?? $decoded );
	}

	/**
	 * An href that the tools may give: http, https, mailto or tel, absolute, or null when the scheme is unsafe or
	 * the address is empty or a fragment alone.
	 *
	 * @param string $href     The href attribute, possibly with HTML entities.
	 * @param string $base_url The post's permalink.
	 */
	private static function safe_url( string $href, string $base_url ): ?string {
		$href = trim( html_entity_decode( $href, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
		if ( '' === $href || str_starts_with( $href, '#' ) ) {
			return null;
		}
		$parts  = wp_parse_url( $href );
		$scheme = is_array( $parts ) && isset( $parts['scheme'] ) ? strtolower( $parts['scheme'] ) : '';
		if ( '' !== $scheme ) {
			if ( ! in_array( $scheme, array( 'http', 'https', 'mailto', 'tel' ), true ) ) {
				return null;
			}
			if ( 'mailto' === $scheme ) {
				return null === self::mailto_address( $href ) ? null : $href;
			}
			if ( 'tel' === $scheme ) {
				$path = is_array( $parts ) ? ( $parts['path'] ?? '' ) : '';
				return '' === $path ? null : 'tel:' . $path;
			}
			if ( empty( $parts['host'] ) ) {
				return null;
			}
			return $href;
		}
		if ( '' === $base_url ) {
			return null;
		}
		$absolute = WP_Http::make_absolute_url( $href, $base_url );
		$resolved = wp_parse_url( $absolute );
		if ( ! is_array( $resolved ) || empty( $resolved['scheme'] ) || empty( $resolved['host'] ) ) {
			return null;
		}
		$resolved_scheme = strtolower( $resolved['scheme'] );
		return in_array( $resolved_scheme, array( 'http', 'https' ), true ) ? $absolute : null;
	}

	/**
	 * The bare email address of a mailto: url, or null when the url is not a mailto: with one address and nothing
	 * else before its fields. The answer guard accepts that bare address as a whole field.
	 *
	 * @param string $url A candidate mailto: url.
	 */
	private static function mailto_address( string $url ): ?string {
		if ( ! str_starts_with( strtolower( $url ), 'mailto:' ) ) {
			return null;
		}
		$target   = substr( $url, strlen( 'mailto:' ) );
		$question = strpos( $target, '?' );
		$path     = rawurldecode( false === $question ? $target : substr( $target, 0, $question ) );
		$path     = trim( $path );
		if ( '' === $path || str_contains( $path, ',' ) ) {
			return null;
		}
		return is_email( $path ) ? $path : null;
	}
}
