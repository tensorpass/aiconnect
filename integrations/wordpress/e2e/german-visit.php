<?php
/**
 * Plugin Name: German visit (AI Connect end to end test)
 * Description: Answers a request with the header X-E2E-German as a site in German would, so one test site covers both.
 *
 * @package AIConnect
 */

defined( 'ABSPATH' ) || exit;

add_filter( 'locale', fn( string $locale ): string => isset( $_SERVER['HTTP_X_E2E_GERMAN'] ) ? 'de_DE' : $locale );
