# What Apple asks for before this app can go live

Read from Apple's pages on 30 December 2026. "Owner" marks what only the account holder (or an Admin) can click.

## Listing limits
| Field | Limit | Source |
|---|---|---|
| Name | 2 to 30 characters | [App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information) |
| Subtitle | 30 characters | same |
| Promotional text | 170 characters | [Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |
| Description | 4,000 characters | same |
| Keywords | 100 bytes, each word more than two characters | same |
| Privacy policy URL | required | [App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information) |
| Support URL | required, full address with https:// | [Platform version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information) |

## Review guidelines that shape the text ([source](https://developer.apple.com/app-store/review/guidelines/))
- 2.3.7: no prices in the name, subtitle, screenshots or previews. So "free" appears in none of them, and not in the keywords. No other apps' names or trademarks as keywords.
- 2.3.3: screenshots show the app in use.
- 2.5.1: say in the description that the app works with Apple Health.
- 5.1.1(i): a privacy policy link in App Store Connect and inside the app.
- 5.1.3: health data is not used for advertising or given to others; nothing false is written to HealthKit (the app writes nothing); no personal health information in iCloud.
- 1.4.1: show the method behind health figures, and remind people to check with a doctor before medical decisions.

## Screenshots ([specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications))
- PNG or JPEG without transparency, 1 to 10 per size.
- Large iPhone ("6.9 inch"): 1320 x 2868 (also 1290 x 2796 or 1260 x 2736). Taken from the iPhone 17 Pro Max simulator.
- Medium iPhone ("6.3 inch"): 1206 x 2622 or 1179 x 2556. Apple's page does not clearly say whether this size is required when the large one is given. If App Store Connect asks for it, take a second set on an iPhone 17 Pro simulator.
- No iPad screenshots: the app is iPhone only.

## Age rating ([questionnaire](https://developer.apple.com/help/app-store-connect/reference/age-ratings)) (Owner)
- Health or Wellness Topics ("calorie tracking, dieting advice, or exercise recommendations"): **Yes**.
- Medical or Treatment Information: **None**.
- Everything else (violence, mature themes, sexual content, gambling, user content, messaging, web access, advertising): **No / None**.
- Parental controls, age assurance: **No**.
- Expected result: **9+** (the rating that lists health and wellness topics).

## App Privacy answers (Owner) ([definitions](https://developer.apple.com/support/app-privacy-on-the-app-store))
Proposed answer: **Data Not Collected**.
- The log, photos and Apple Health figures stay on the iPhone. Data processed only on the device is not "collected".
- When a person scans a barcode or taps "Search brands online", the barcode number or the search words go to Open Food Facts to answer that request. Apple does not count data as collected when it is not kept longer than needed to answer.
- **To confirm before ticking:** this answer rests on Open Food Facts not keeping those requests in a way tied to a person. We cannot see their servers. Read their [privacy page](https://world.openfoodfacts.org/privacy); if they keep search words with IP addresses for longer, declare "Search History", not linked to identity, not used for tracking.
- No tracking, so no tracking permission prompt.

## Regulated medical device (Owner)
- Needed because the category is Health & Fitness, for the US, UK and EEA: [news](https://developer.apple.com/news/?id=nyqbfz1y), [steps](https://developer.apple.com/help/app-store-connect/manage-app-information/declare-regulated-medical-device-status).
- App Store Connect > the app > General > App Compliance > Regulated Medical Devices > Declare. Answer: **No**.

## EU Digital Services Act trader status (Owner)
- Must be declared, trader or not: [help](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-compliance-information). Business > Agreements > Compliance > Digital Services Act.
- A trader's address, phone and email are shown on the product page in the EU. Whether you are a trader is a legal call that is yours; Apple cannot make it, and neither can this file.
- The account may already have answered this for the other app on it. Check.

## Export compliance
`ITSAppUsesNonExemptEncryption` is false in the app (only Apple's HTTPS), so no paperwork per build.

## Only the owner can do these
1. Make the app record: Apps > + > New App, iOS, bundle ID `com.tyrellpowe.nononsensecal`, English (U.S.).
2. Category: Health & Fitness.
3. Age rating, App Privacy, medical device status, trader status (above).
4. Content rights: the app shows third-party data (USDA, public domain; Open Food Facts, Open Database Licence), credited in the app.
5. Pricing: price 0, and choose countries.
6. App Review contact: first name, last name, phone, email. Notes are in `store/`. No sign-in is needed.
7. Publish the privacy and support pages (`store/site/`) somewhere public and put their addresses in App Store Connect.
8. Submit for review and release. The pipeline never does either.
