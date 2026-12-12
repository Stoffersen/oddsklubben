import unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
class RomeTripTests(unittest.TestCase):
    def test_button_order_and_return_navigation(self):
        page = (ROOT / "index.html").read_text()
        self.assertLess(page.index('id="openEntry"'), page.index('id="openRomeTrip"'))
        self.assertLess(page.index('id="openStandings"'), page.index('id="openRomeTrip"'))
        self.assertLess(page.index('id="homeClubTitle"'), page.index('id="openRomeTrip"'))
        self.assertIn('id="romeTripPage" class="rome-trip-page" hidden', page)
        self.assertIn('document.getElementById("romeTripPage").hidden=true', page)
        self.assertIn('document.getElementById("backRomeTrip").onclick=close', page)
        self.assertIn('2027-03-16T00:00:00+01:00', page)
        self.assertIn('Date.now()<expires', page)
        self.assertIn('button.hidden=!active', page)
    def test_trip_information(self):
        page = (ROOT / "index.html").read_text().split('id="romeTripPage"',1)[1].split('<main id="trophies"',1)[0]
        for value in ('EJU2996','EJU2995','15:00','17:20','12:00','14:30','Hotel Tirreno','Lazio','Juventus','blok 22B','45 × 36 × 20 cm'):
            self.assertIn(value,page)
        self.assertIn('Endeligt kamptidspunkt afventes',page)

    def test_booked_rome_airport_transfer(self):
        page = (ROOT / "index.html").read_text().split('id="romeTripPage"',1)[1].split('<main id="trophies"',1)[0]
        for value in ('Leonardo Express','Fiumicino Lufthavn → Roma Termini','Roma Termini → Fiumicino Lufthavn','✓ Booket'):
            self.assertIn(value,page)
        self.assertIn('Transport til og fra Hamborg Lufthavn',page)

    def test_trip_has_no_prices(self):
        page = (ROOT / "index.html").read_text().split('id="romeTripPage"',1)[1].split('<main id="trophies"',1)[0]
        self.assertIn('<h1>Fodboldtur til Rom</h1>',page)
        self.assertNotRegex(page, r'\d\s*(?:€|kr\.)')
        self.assertNotIn('Samlet pris',page)

    def test_compact_trip_intro(self):
        page = (ROOT / "index.html").read_text()
        intro = page.split('<header class="rome-trip-hero">',1)[1].split('</header>',1)[0]
        self.assertEqual(intro, '<h1>Fodboldtur til Rom</h1><p>Her finder du praktiske oplysninger om turen, efterhånden som de er klar.</p>')
        self.assertIn('.rome-trip-hero{color:#163d27;margin:8px 0 14px;padding:0}',page)
