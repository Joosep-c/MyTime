# MyTime – kalenteri

Oma kalenteri työvuoroille, tapaamisille, vapaa-ajalle ja muille menoille kellonajasta kellonaikaan. Viikon tai kuukauden voi jakaa yksittäiselle kaverille, ja jokaisesta merkinnästä valitaan, näkyykö se kaverille otsikolla vai pelkkänä harmaana varattuna aikana. Kaveri ei voi muokata kalenteria – hän voi vain ehdottaa aikaa, jonka omistaja hyväksyy tai hylkää.

- Toimii selaimessa ja asentuu puhelimen kotinäytölle sovelluksena (PWA)
- Kirjautuminen Google-tilillä tai sähköpostilla
- Tiedot tallentuvat Firebaseen (ilmainen Spark-taso riittää hyvin henkilökäyttöön)
- Yksityisyys on pakotettu tietokannan säännöillä (`firestore.rules`): jaon näkee vain sen tekijä ja kaveri, jolle se on tehty

## Käyttöönotto (n. 15 min, kerran)

### 1. Ota GitHub Pages käyttöön
1. Avaa tämä repositorio → **Settings** → **Pages**.
2. Kohdassa *Build and deployment* valitse **Source: Deploy from a branch**, **Branch: main** ja kansio **/ (root)** → **Save**.
3. Hetken päästä sovellus on osoitteessa `https://<käyttäjänimi>.github.io/MyTime/`. Se näyttää ohjeen, kunnes kohta 2 on tehty.

### 2. Luo Firebase-projekti
1. Mene osoitteeseen <https://console.firebase.google.com> ja valitse **Create a project** (Google Analyticsia ei tarvita).
2. **Build → Authentication → Get started → Sign-in method**:
   - ota käyttöön **Google**
   - ota käyttöön **Email/Password**
3. **Build → Firestore Database → Create database**: valitse sijainniksi esim. `europe-north1 (Finland)` ja **production mode**.
4. Avaa Firestoren **Rules**-välilehti, korvaa sisältö tämän repositorion tiedoston `firestore.rules` sisällöllä ja paina **Publish**.
5. **Project settings** (ratas) → *Your apps* → **Web** (`</>`) → anna nimeksi *MyTime* → **Register app**. Kopioi näkyviin tuleva `firebaseConfig`.
6. Avaa tässä repositoriossa tiedosto `firebase-config.js`, paina kynäkuvaketta ja liitä arvot lainausmerkkien sisään. Tallenna painamalla **Commit changes**.

### 3. Salli sovelluksen osoite kirjautumisessa
Firebase → **Authentication → Settings → Authorized domains → Add domain** → lisää `<käyttäjänimi>.github.io`.

Valmista! Avaa sovellus ja kirjaudu.

## Asentaminen puhelimeen
- **iPhone (Safari):** avaa sovelluksen osoite → Jaa-painike → **Lisää Koti-valikkoon**.
- **Android (Chrome):** avaa osoite → valikko ⋮ → **Asenna sovellus**.

Jos Google-kirjautuminen ei toimi kotinäytölle asennetussa iPhone-sovelluksessa, käytä sähköpostikirjautumista tai kirjaudu ensin Safarissa.

## Kavereiden lisääminen
Lähetä kaverille sovelluksen osoite. Kun hän on kirjautunut kerran (sähköpostikäyttäjän pitää myös vahvistaa osoitteensa), löydät hänet jakoa tehdessä hänen sähköpostiosoitteellaan. Käyttäjälistaa ei voi selata – vain tarkka sähköpostiosoite löytää henkilön.

## Mitä kaveri näkee
| Tieto | Näkyvä merkintä | Harmaa merkintä |
|---|---|---|
| Päivä ja kellonaika | ✓ | ✓ (vain "Varattu") |
| Otsikko ja tyyppi | ✓ | – |
| Lisätiedot | – | – |
| Voiko ehdottaa samalle ajalle | kyllä (varoituksella) | ei |

Harmaiden merkintöjen otsikot ja kaikkien merkintöjen lisätiedot eivät koskaan lähde jaettuun tietoon.

## Tiedostot
| Tiedosto | Sisältö |
|---|---|
| `index.html`, `style.css`, `app.js` | Sovellus |
| `firebase-config.js` | Oman Firebase-projektin asetukset |
| `firestore.rules` | Tietokannan käyttöoikeussäännöt |
| `sw.js`, `manifest.webmanifest`, `icon*.svg` | Asennettava sovellus ja offline-tuki |

## Tietorakenne (Firestore)
- `users/{uid}/events/{id}` – omat merkinnät (vain omistaja)
- `users/{uid}/meta/notes` – kuukauden tehtävät ja ensi kuun lista (vain omistaja)
- `people/{sähköposti}` – sähköposti → käyttäjä, vain tarkka haku
- `shares/{id}` – yksi jaettu jakso yhdelle kaverille (omistaja ja kaveri)
- `proposals/{id}` – ehdotus (ehdottaja ja vastaanottaja)
