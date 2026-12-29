#!/usr/bin/env bash
# The plugin end to end: WordPress at http://localhost:5046 with the plugin, a post to find, a post for members
# only, a page longer than one part of get_post, and a page per form of the chat, then the Playwright tests with the
# built AI Wallet and pretty permalinks, then the sign in tests again with plain permalinks, then the WooCommerce tests
# once WooCommerce and its products are in, once per stock display setting, then the event tests once The Events
# Calendar and its events are in. Each run keeps its screenshots in test-results/<pass>.
# The stack and its volumes are removed on exit. Needs the SDK built (npm run build) and the wallet built in
# ../aiwallet, or AIWALLET_DIST.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
cd "$here"
"$here/scripts/package.sh" > /dev/null

trap 'docker compose --profile cli down -v' EXIT
docker compose up -d --wait

wp() {
  docker compose run --rm -T cli wp "$@"
}

# A password made for this run, which the editor test signs in with.
export WP_ADMIN_PASSWORD="$(openssl rand -hex 12)"
wp core install --url=http://localhost:5046 --title='Sourdough Club' --admin_user=admin \
  --admin_password="$WP_ADMIN_PASSWORD" --admin_email=admin@example.com --skip-email
wp rewrite structure '/%postname%/'
wp plugin activate aiconnect
wp option update aiconnect_dev_id CkGjwUJL7S9F2FYyvFnh1ShgznwmoafdqD2BXZMzNnca
wp post create --post_type=post --post_status=publish --post_title='Feeding a sourdough starter' \
  --post_content='<!-- wp:paragraph --><p>Feed the starter twice a day with equal weights of flour and water.</p><!-- /wp:paragraph -->'
wp post create --post_type=post --post_status=publish --post_title='Shaping a loaf' \
  --post_content='<!-- wp:heading --><h2>Shaping</h2><!-- /wp:heading --><!-- wp:paragraph --><p title="tension &gt; speed">Fold the dough&apos;s edges in.</p><!-- /wp:paragraph --><!-- wp:list --><ul><li>Fold</li><li>Roll</li></ul><!-- /wp:list -->'
wp post create --post_type=post --post_status=publish --post_title='Cold proofing for members' --tags_input=members \
  --post_content='<!-- wp:paragraph --><p>Proof the dough at 4 degrees for 14 hours.</p><!-- /wp:paragraph -->'
wp post create --post_type=post --post_status=draft --post_title='Draft about rye bread' \
  --post_content='This draft stays out of the tools.'
# A straight apostrophe in the title, which WordPress turns into the entity &#8217;.
wp post create --post_type=post --post_status=publish --post_title="Don't rush the proof" \
  --post_content='<!-- wp:paragraph --><p>Autolyse the flour and water for an hour before you add salt.</p><!-- /wp:paragraph -->'
# A short page in Chinese, whose words mostly hold two characters.
wp post create --post_type=page --post_status=publish --post_title='退课须知' \
  --post_content='<!-- wp:paragraph --><p>课程开始前四十八小时取消，可全额退款。</p><!-- /wp:paragraph -->'
# A page in Japanese that shares only です, "is", with a query about returns.
wp post create --post_type=page --post_status=publish --post_title='お問い合わせ' \
  --post_content='<!-- wp:paragraph --><p>電話の受付は平日の九時から五時までです。</p><!-- /wp:paragraph -->'
# A page longer than one part of get_post, whose answer comes after the first part.
questions="$(for n in $(seq 1 200); do
  printf '<!-- wp:paragraph --><p>Question %d: every class starts at nine and ends at noon.</p><!-- /wp:paragraph -->' "$n"
done)"
wp post create --post_type=page --post_status=publish --post_title='Class questions' \
  --post_content="$questions<!-- wp:paragraph --><p>Can I get a refund? Cancel up to 48 hours before a class for a full refund.</p><!-- /wp:paragraph -->"
# A page in Burmese, whose vowels are combining marks, that holds two of the three words of a query.
wp post create --post_type=page --post_status=publish --post_title='အတန်း မေးခွန်းများ' \
  --post_content='<!-- wp:paragraph --><p>အတန်း မစမီ ၄၈ နာရီအလို ပယ်ဖျက်ပါက ငွေအပြည့် ပြန်အမ်းပါမည်။</p><!-- /wp:paragraph -->'
wp post create --post_type=page --post_status=publish --post_name=ask --post_title='Ask the club' \
  --post_content='[aiconnect_chat variant="inline" heading="Ask the club"]'
wp post create --post_type=page --post_status=publish --post_name=ask-block --post_title='Ask with the block' \
  --post_content='<!-- wp:aiconnect/chat {"variant":"popup","launcherLabel":"Ask the club"} /-->'

WP_PERMALINKS=pretty npx playwright test -c "$here/playwright.config.ts" --output "$here/test-results/pretty" "$@"

wp rewrite structure ''
WP_PERMALINKS=plain npx playwright test -c "$here/playwright.config.ts" --output "$here/test-results/plain" \
  signIn "$@"

# WooCommerce 10.7.1, the last version that runs on the WordPress 6.8 of compose.yaml, with a product for each way
# a shop shows a price and its stock, on pretty permalinks again, which the address of the MCP server needs.
wp rewrite structure '/%postname%/'
wp plugin install woocommerce --version=10.7.1 --activate
product() {
  wp wc product create --user=admin --porcelain "$@"
}
cap="$(product --name='Trail Runner Cap' --regular_price=25)"
product --name='Trail Runner Shoes' --regular_price=120 --sale_price=89 --manage_stock=true --stock_quantity=14 \
  --description='Lightweight trail running shoes with a grippy outsole for wet paths.'
socks="$(product --name='Trail Runner Socks' --regular_price=15 --in_stock=false)"
shirt="$(product --name='Trail Runner Shirt' --type=variable \
  --attributes='[{"name":"Size","options":["S","M","L"],"variation":true}]')"
wp wc product_variation create "$shirt" --user=admin --regular_price=30 --attributes='[{"name":"Size","option":"S"}]'
wp wc product_variation create "$shirt" --user=admin --regular_price=32 --in_stock=false \
  --attributes='[{"name":"Size","option":"M"}]'
wp wc product_variation create "$shirt" --user=admin --regular_price=35 --attributes='[{"name":"Size","option":"L"}]'
product --name='Trail Runner Kit' --type=grouped --grouped_products="[$cap,$socks]"
product --name='Trail Runner Laces' --regular_price=5 --manage_stock=true --stock_quantity=2
# e2e/hidden-prices.php hides the price of these two, as a plugin that hides prices does.
product --name='Trail Runner Gloves' --regular_price=40 --sale_price=30 --manage_stock=true --stock_quantity=5
product --name='Trail Runner Poles' --regular_price=60

# The WooCommerce tests, once for each stock display setting of the shop, which the pass names in WP_WOOCOMMERCE.
for format in always low_amount no_amount; do
  wp option update woocommerce_stock_format "${format/always/}"
  WP_WOOCOMMERCE="$format" npx playwright test -c "$here/playwright.config.ts" \
    --output "$here/test-results/woocommerce-$format" woocommerce.e2e "$@"
done

# Then with taxes on and each visitor located by country, where a page adds the tax of the visitor's country.
# A new shop shows its visitors a coming soon page in place of its products until it is launched.
wp option update woocommerce_coming_soon no
wp option update woocommerce_calc_taxes yes
wp option update woocommerce_tax_display_shop incl
wp option update woocommerce_default_customer_address geolocation
wp wc tax create --user=admin --country=DE --rate=19 --name=VAT
wp wc tax create --user=admin --country=FR --rate=20 --name=VAT
WP_WOOCOMMERCE=taxes npx playwright test -c "$here/playwright.config.ts" \
  --output "$here/test-results/woocommerce-taxes" woocommerce.e2e "$@"

# The Events Calendar 6.17.5.1, the last version that runs on the WordPress 6.8 of compose.yaml, with an event at a
# venue, one that lasts whole days, and one with no end at a venue whose page is a draft. WooCommerce is turned off,
# since the two together pass the 128 MB of memory of the cli service.
wp plugin deactivate woocommerce
wp plugin install the-events-calendar --version=6.17.5.1 --activate
wp eval '
  $venue = fn( $name, $address ) => tribe_create_venue( array(
    "Venue" => $name, "Address" => $address, "City" => "Bristol", "Country" => "United Kingdom", "post_status" => "publish",
  ) );
  $event = fn( $event ) => tribe_events()->set_args( $event + array( "status" => "publish" ) )->create();
  $loft  = $venue( "Quay Loft", "3 Quay Street" );
  $event( array(
    "title" => "Harbour Jazz Night", "description" => "Live jazz with the Quay Quartet.",
    "start_date" => "2031-01-22 19:30:00", "end_date" => "2031-01-22 22:30:00", "timezone" => "Europe/London",
    "venue" => $venue( "Harbour Hall", "12 Quay Street" ), "cost" => "15", "currency_symbol" => "£",
  ) );
  $event( array(
    "title" => "Harbour Jazz Weekend", "all_day" => true,
    "start_date" => "2031-07-11", "end_date" => "2031-07-13", "timezone" => "Europe/London",
  ) );
  $event( array(
    "title" => "Harbour Jazz Jam", "venue" => $loft, "cost" => "0",
    "start_date" => "2031-03-05 20:00:00", "end_date" => "2031-03-05 20:00:00", "timezone" => "Asia/Dubai",
  ) );
  wp_update_post( array( "ID" => $loft, "post_status" => "draft" ) );
'
WP_EVENTS=1 npx playwright test -c "$here/playwright.config.ts" --output "$here/test-results/events" events.e2e "$@"
