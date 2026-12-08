# Shopdesk

Shopdesk is a separate printing and shop-management workspace. The desktop/mobile site and Android app share the same isolated Supabase database through Supabase Auth and the Data API. No data import or link to an earlier store system is required.

## Set up the new database

1. Open the **new** Supabase project. In SQL Editor, run `setup.sql` once. It installs in a transaction and expects a clean project.
2. In Authentication → Users, create or invite an admin and any staff using email/password. Turn off public sign-ups in Authentication settings. Use the created users' IDs to assign membership from SQL Editor.

   ```sql
   insert into public.members(user_id, role)
   values ('<admin-user-uuid>', 'admin'),
          ('<staff-user-uuid>', 'staff');
   ```

   Omit the staff row until you have a staff account. Add and remove memberships in SQL Editor. Staff can manage operational records. Admins can also update GST settings and view the audit history.
3. Sign in and configure both GST profiles in Settings. Each needs a unique GSTIN that matches its state code. Enter the registered address and legal name and optionally add a logo, contact details, bank, UPI and terms. Use a short invoice prefix such as G1 or G2. Invoice numbers include the registration slot, financial year and a serial. Choose a short prefix to leave room for growing serials within the 16-character limit. A replacement GSTIN needs a fresh prefix after the profile has been used.
4. Verify the first two orders and invoices with the test procedure below before using the system for live billing.

The app accepts image uploads up to 1 MB in PNG, JPEG or WebP. Logos are stored on the profile and copied into invoice snapshots. Customers are matched automatically by normalized phone when available. Use the customer search and picker to link customers who have no phone number.

### Set up login ID `aoneprint`

Create a confirmed email/password user in the new Supabase project's Authentication → Users area with email `aoneprint@accounts.shopdesk.example`. Set the password privately in Supabase and use that user's UUID for the admin membership above. Enter `aoneprint` in the Shopdesk login form on the website or Android app. Other users can continue signing in with their own email addresses. The reserved alias has no mailbox, so an administrator must reset that account's password through Supabase.

## Website and Vercel

Install Node.js 22 or newer. From the source directory:

```bash
npm ci
export SHOP_SUPABASE_URL='https://<new-project-ref>.supabase.co'
export SHOP_SUPABASE_PUBLISHABLE_KEY='<publishable or legacy anon key>'
npm run build
npm test
```

Never use a service-role or secret key in these environment variables. They are compiled into public web and Android assets. An unset URL/key shows a sample workspace with read-only data. A configured site also supports `?demo=1#dashboard` for the sample.

Import the source into a **new** Vercel project. Set both environment variables for the intended Vercel environments. Build command `npm run build`, output directory `dist`, framework preset **Other**. The included `vercel.json` sets these defaults. Before deploying, place the signed APK for the same Supabase project at `dist/shopdesk.apk` and include it with the deployment source. If committing the public APK to a private release repository, add it explicitly because the source ignores build-generated APKs. Use a fresh deployment after any env change. Change the hardcoded Android download origin in `src/app.js` and `MainActivity.java` if serving future APK downloads from a different website.

## Android build and updates

The APK targets Android 15 and runs on Android 11 or newer with an up-to-date Android System WebView. It bundles the production assets and connects to the configured Supabase project directly. It supports native file picking, the Android printing service and opening WhatsApp links.

Install JDK 17+, SDK Platform 35, Android build-tools 35, and `zip`. Reuse the production signing key for updates. For a new release line you can generate a dedicated signing key with `keytool -genkeypair`; keep the encrypted keystore and its passphrase in separate secure backups. From the source directory, install npm dependencies and set the two website variables plus:

```bash
export ANDROID_JAR=/path/to/sdk/platforms/android-35/android.jar
export ANDROID_BUILD_TOOLS=/path/to/sdk/build-tools/35.0.0
export SHOP_KEYSTORE=/path/to/release.p12
export SHOP_SIGNING_ALIAS=shopdesk
read -rsp 'Signing passphrase: ' SHOP_SIGNING_PASSWORD
export SHOP_SIGNING_PASSWORD
export SHOP_VERSION_CODE=2
export SHOP_VERSION_NAME=1.0.1
bash android/build.sh
unset SHOP_SIGNING_PASSWORD
```

The APK is produced at `dist/shopdesk.apk` and the build prints the verification result and certificate fingerprint. Install updates over the existing APK. Use the same signing key, package ID `in.shopdesk.app`, WebView asset origin, and a higher version code. Those conditions preserve local drafts and sessions on supported devices. Use the same Supabase project to preserve server data. Clearing app storage or uninstalling deletes device-only drafts. A signing certificate change without a supported key rotation cannot replace the installed application. The initial build uses a dedicated release key. Export and secure that key before the build workspace is deleted if you plan to distribute this APK.

## Invoice and ledger behaviour

- Order numbers use the order calendar year. Once saved, the order keeps its registration slot, year and number. Edits may change items and other draft financial fields without rewriting payments. Status updates and further payments remain available after invoice finalization.
- Financial invoice fields freeze at finalization, including the seller saved with the order, line taxes, customer and the amount received at issue time. Later payments show in the order and ledger. Finalized records are immutable for ordinary app users. The app has an audit trail. GST returns, IRN/e-invoicing, reverse charge, credit notes and composition-scheme billing are outside this workflow.
- Configure item rates explicitly. The standard tax rule uses seller state versus place of supply, and a separate option applies IGST for qualifying transactions. Item discounts are allocated proportionally. The database rounds currency to paise and uses half-up rounding for split tax, assigning the remainder to SGST or UTGST. Use the tax treatment and HSN/SAC applicable to the transaction. Non-GST invoices use the Shopdesk label and have an independent invoice series.
- Reports use payment dates and distinguish collections from other income. Common Business is its own ledger scope and is included once in combined views.
- WhatsApp opens with a prefilled message. Tap Send yourself. Save PDFs with Print / Save PDF and attach them manually.
- Drafts are kept in the browser or Android WebView storage. Retry a pending order from the same workspace. The database uses transaction locks and request IDs to recognize repeated submissions and protect concurrent edits.
- The read-only sample data is synthetic and stored in the frontend bundle, separate from live traffic.

## Verification

Run `npm test` for transaction-level tests against a disposable PostgreSQL instance. It exercises both registrations, counters, invoice snapshot isolation, blank delivery date, repeat attempts, saved-order edits with existing payments, non-GST, common ledger entries, and access controls.

For live acceptance, sign in as staff, save orders for each profile and a Non-GST order with a blank delivery date, record Cash and Online payments, then review profile filters and the combined ledger. Finalize both GST invoices, change a profile as admin, and reopen the invoices to compare name, GSTIN and bank details. Print a long invoice with several dozen short rows, check all pages in Save PDF, then open its WhatsApp message without sending. Install the signed APK, sign in to the same project, confirm orders appear, test Android Back from order and invoice screens, and repeat print, logo selection and WhatsApp.

## Manual estimates

On an existing Aone Prints database, run [migrations/manual-estimates.sql](migrations/manual-estimates.sql) once in the same Supabase project's SQL Editor. For a fresh installation, run it after `setup.sql`. The migration adds estimate records, an estimate catalog, enquiries and Non-GST business details. It does not migrate or rewrite existing orders or invoices.

- Use the GST 1, GST 2, or Non-GST navigation group to open its orders and estimates or create an estimate with that profile preselected.
- Owners edit the two GST registrations in Settings, configure Non-GST seller details, add estimate catalog items, and view combined estimate reporting under All Profiles. Staff can make enquiries and estimates, including manual line items and editable copies of catalog items.
- Saved estimates receive a separate sequence by profile and calendar year. The database calculates discounts, per-line GST, charges and rounding and saves a snapshot of seller and customer details.
- The estimate view supports printing, saving a PDF and opening a WhatsApp message with estimate details. Attach the PDF manually if needed. Estimates do not post to collections or the order ledger.

## Saved order products

Run [migrations/saved-products.sql](migrations/saved-products.sql) once in the existing Shopdesk Supabase project's SQL Editor. Fresh databases need `setup.sql` first. The existing admin and staff accounts can save and reuse products.

In a New Order row, enter a job name and optionally fill in specs, unit and price. **Save Product** adds those fields to the catalog without submitting the order. Use **Add Saved Product** to search and copy a saved product into the order. You can edit the copied fields freely. Names, specs and units are matched case-insensitively with whitespace normalized. A price change alone does not create another catalog entry.
