<?php
/**
 * Unit tests for AIConnect_Content_Links, with the WordPress functions it calls stubbed. Run from the repository
 * with: php integrations/wordpress/scripts/test-content-links.php
 *
 * @package AIConnect
 */

declare(strict_types=1);

define( 'ABSPATH', __DIR__ . '/' );

function strip_shortcodes( string $content ): string {
	return preg_replace( '/\[\/?[^\]]+\]/', '', $content ) ?? $content;
}

function wp_strip_all_tags( string $text ): string {
	return trim( strip_tags( $text ) );
}

function wp_parse_url( string $url, int $component = -1 ) {
	return parse_url( $url, $component );
}

function is_email( string $email ) {
	return false !== filter_var( $email, FILTER_VALIDATE_EMAIL ) ? $email : false;
}

final class WP_Http {
	public static function make_absolute_url( $maybe_relative_path, $url ) {
		if ( empty( $url ) ) {
			return $maybe_relative_path;
		}
		$url_parts = parse_url( $url );
		$relative  = parse_url( $maybe_relative_path );
		if ( ! $url_parts || ! $relative ) {
			return $maybe_relative_path;
		}
		if ( ! empty( $relative['scheme'] ) ) {
			return $maybe_relative_path;
		}
		$absolute = ( $url_parts['scheme'] ?? 'https' ) . '://';
		if ( isset( $relative['host'] ) ) {
			$absolute .= $relative['host'];
		} else {
			$absolute .= $url_parts['host'] ?? '';
			$path      = $relative['path'] ?? '';
			if ( str_starts_with( $path, '/' ) ) {
				$absolute .= $path;
			} else {
				$base_path = $url_parts['path'] ?? '/';
				$dir       = preg_replace( '#/[^/]*$#', '/', $base_path ) ?? '/';
				$absolute .= $dir . $path;
			}
		}
		if ( isset( $relative['query'] ) ) {
			$absolute .= '?' . $relative['query'];
		}
		if ( isset( $relative['fragment'] ) ) {
			$absolute .= '#' . $relative['fragment'];
		}
		return $absolute;
	}
}

require_once dirname( __DIR__ ) . '/aiconnect/includes/class-aiconnect-content-links.php';

$failed = 0;
$assert = function ( bool $ok, string $message ) use ( &$failed ): void {
	if ( $ok ) {
		echo "ok - $message\n";
		return;
	}
	echo "not ok - $message\n";
	$failed++;
};

$base = 'https://smile.example/implants/';
$clinic = <<<'HTML'
<p>Implants take two visits. The first visit is free.</p>
<div class="wp-block-buttons"><div class="wp-block-button">
<a class="wp-block-button__link" href="https://calendly.com/smile-clinic/first-visit">Book your free visit</a>
</div></div>
<p>Questions? <a href="tel:+15550100">Call us</a> or <a href="mailto:hello@smile.example">write to us</a>.</p>
HTML;

$links = AIConnect_Content_Links::from_html( $clinic, $base );
$assert(
	$links === array(
		array(
			'text' => 'Book your free visit',
			'url'  => 'https://calendly.com/smile-clinic/first-visit',
		),
		array(
			'text' => 'Call us',
			'url'  => 'tel:+15550100',
		),
		array(
			'text'  => 'write to us',
			'url'   => 'mailto:hello@smile.example',
			'email' => 'hello@smile.example',
		),
	),
	'a clinic page keeps its booking, phone and email links as whole fields'
);

$assert( array() === AIConnect_Content_Links::from_html( '<p>No links here.</p>', $base ), 'a page with no links gives an empty list' );

$nested = AIConnect_Content_Links::from_html(
	'<a href="https://smile.example/ask/"><strong>club&nbsp;chat</strong></a>',
	$base
);
$assert(
	$nested === array(
		array(
			'text' => 'club chat',
			'url'  => 'https://smile.example/ask/',
		),
	),
	'nested tags and &nbsp; become plain link text'
);

$entities = AIConnect_Content_Links::from_html(
	'<a href="https://smile.example/path?a=1&amp;b=2">Details</a>',
	$base
);
$assert(
	( $entities[0]['url'] ?? null ) === 'https://smile.example/path?a=1&b=2',
	'HTML entities in href are decoded'
);

$relative = AIConnect_Content_Links::from_html( '<a href="/ask/">Ask</a>', $base );
$assert(
	$relative === array(
		array(
			'text' => 'Ask',
			'url'  => 'https://smile.example/ask/',
		),
	),
	'a relative href becomes absolute against the post'
);

$unsafe = AIConnect_Content_Links::from_html(
	'<a href="javascript:alert(1)">x</a><a href="data:text/html,hi">y</a><a href="#top">z</a><a href="">e</a>',
	$base
);
$assert( array() === $unsafe, 'javascript, data, fragment-only and empty hrefs are dropped' );

$dup = AIConnect_Content_Links::from_html(
	'<a href="https://calendly.com/a">One</a><a href="https://calendly.com/a">Two</a>',
	$base
);
$assert(
	$dup === array(
		array(
			'text' => 'One',
			'url'  => 'https://calendly.com/a',
		),
	),
	'a repeated url is kept once, with its first text'
);

$many = '';
for ( $i = 1; $i <= 25; $i++ ) {
	$many .= '<a href="https://smile.example/p/' . $i . '">P' . $i . '</a>';
}
$capped = AIConnect_Content_Links::from_html( $many, $base );
$assert( 20 === count( $capped ), 'at most twenty links are kept' );
$assert( 'https://smile.example/p/20' === ( $capped[19]['url'] ?? null ), 'the twentieth link is the last kept' );

$mailto_fields = AIConnect_Content_Links::from_html(
	'<a href="mailto:hello@smile.example?subject=Visit">Mail</a>',
	$base
);
$assert(
	$mailto_fields === array(
		array(
			'text'  => 'Mail',
			'url'   => 'mailto:hello@smile.example?subject=Visit',
			'email' => 'hello@smile.example',
		),
	),
	'a mailto: with fields keeps the url and the bare email'
);

$assert(
	array() === AIConnect_Content_Links::from_html( '<a href="mailto:">Empty</a>', $base ),
	'an empty mailto: is dropped'
);

if ( $failed > 0 ) {
	fwrite( STDERR, "$failed assertion(s) failed\n" );
	exit( 1 );
}
echo "All content-links assertions passed\n";
