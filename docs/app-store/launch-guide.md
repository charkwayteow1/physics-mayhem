# Getting Physics Mayhem onto the App Store

The app, the ads and the upload are built. These steps need your accounts, so only you can do them.
Do them in this order: steps 1 and 2 involve waiting for approval.

## 1. Join the Apple Developer Program (US$99 a year)

[Enroll here](https://developer.apple.com/programs/enroll/) as an individual. Your legal name shows as the seller.

Then, in [App Store Connect](https://appstoreconnect.apple.com), open **Business** and accept the free apps agreement. To sell in the EU you must also declare whether you are a "trader". Apps that earn money from ads usually are, and Apple then shows your contact details on the EU store page. You can leave the EU out at first if you'd rather not.

## 2. Set up AdMob (free)

1. Sign up at [admob.google.com](https://admob.google.com) and add your payment details.
2. **Apps, Add app**: iOS, not yet listed, name "Physics Mayhem".
3. **Ad units, Add ad unit**: create one **Interstitial** and one **Rewarded** (reward: 1, "coins").
4. **Privacy & messaging**: create and publish the European regulations message and the US states message for this app. Without them, ads won't load for players in those places. Don't add an IDFA message: the game already shows Apple's prompt.
5. Put the three ids in `app.config.json` at the top of the repo:

```json
{
  "version": "1.0.0",
  "admob": {
    "appId": "ca-app-pub-…~…",
    "interstitial": "ca-app-pub-…/…",
    "rewarded": "ca-app-pub-…/…"
  }
}
```

These ids are not secret. Never tap your own live ads: Google closes accounts for it.

## 3. Create the app in App Store Connect

**Apps, +, New App**: iOS, name "Physics Mayhem", bundle id `com.charkwayteow1.physicsmayhem`, SKU `physics-mayhem`.

If the bundle id isn't in the list, first register it under [Identifiers](https://developer.apple.com/account/resources/identifiers/list) (App IDs, App, explicit). It can never change after the first upload. If the name is taken, try "Physics Mayhem: Sky Siege".

## 4. Let the cloud Mac upload builds

In App Store Connect: **Users and Access, Integrations, App Store Connect API, +**. Give the key the **Admin** role (Apple needs it to sign in the cloud) and download the `.p8` file. You can download it only once.

In GitHub: **Settings, Secrets and variables, Actions**, add four repository secrets:

| Secret | Where to find it |
| --- | --- |
| `APPLE_TEAM_ID` | [Membership details](https://developer.apple.com/account#MembershipDetailsCard), Team ID |
| `ASC_KEY_ID` | Next to the key you made |
| `ASC_ISSUER_ID` | Above the list of keys |
| `ASC_KEY_P8` | The whole text of the `.p8` file |

Enter these directly on GitHub. Don't paste the key into a chat or commit it.

Then **Actions, Upload to App Store Connect, Run workflow**. The build shows up in TestFlight after Apple processes it.

## 5. Try it on your iPhone

Install [TestFlight](https://apps.apple.com/app/testflight/id899247664), add yourself as an internal tester, and play it. Check the speed, the sound, and that ads open and close.

## 6. Submit

Fill in the store page from [listing.md](listing.md), upload the screenshots (`phone-*` for the large iPhone size, `phone-medium-*` for the medium one, `ipad-*` for the 13-inch iPad), choose the build and press **Submit for Review**.

## 7. After it goes live

1. In AdMob, link the app to its App Store page. Google then reviews it. Ads are limited until that's done.
2. Google asks for an `app-ads.txt` file at the **root** of the website on your store page. `charkwayteow1.github.io/physics-mayhem/` isn't a root, so use your own domain: set it as the Marketing URL and put the file AdMob gives you at `yourdomain.com/app-ads.txt`.

## Updating the app

Raise `version` in `app.config.json`, merge to `main`, and run the upload workflow again. The build number goes up by itself.

## Running it from your own Mac

Needs Xcode 26 or later and Node 22. A free Apple ID is enough to put it on your own iPhone, for 7 days at a time.

```bash
npm install
npm run ios:open
```

In Xcode, open the App target, **Signing & Capabilities**, pick your team, choose your iPhone at the top and press Run.
