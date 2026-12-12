import json,re,subprocess,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class PlayerDashboardTests(unittest.TestCase):
    def test_archive_data_and_dashboard(self):
        page=(ROOT/"spillere.html").read_text()
        raw=json.loads(re.search(r'const raw=(\[.*?\]);',page,re.S).group(1))
        self.assertEqual(len(raw),497)
        self.assertEqual(len({x["match"] for x in raw}),17)
        for mode in ("rank","clubs","matches","repeat","latest","all"):
            self.assertIn(f'data-mode="{mode}"',page)
        self.assertIn('id="browseResults" hidden',page)
        self.assertIn('limit=40',page)
        self.assertIn('data-letter',page)
        self.assertIn('href="index.html" aria-label="Tilbage til appens forside"',page)
    def test_javascript_syntax(self):
        page=(ROOT/"spillere.html").read_text()
        js=page.split("<script>",1)[1].split("</script>",1)[0]
        subprocess.run(["node","--check"],input=js,text=True,check=True)
