import unittest,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class PlayerArchiveNavigationTests(unittest.TestCase):
    def test_navigation_hooks_and_history(self):
        page=(ROOT/"spillere.html").read_text()
        self.assertIn('history.pushState(snapshot(),"")',page)
        self.assertIn('history.back()',page)
        self.assertIn('window.addEventListener("popstate"',page)
        self.assertIn('scroll:window.scrollY',page)
        self.assertIn('limit=state.limit',page)
        self.assertIn('id="dialogBack"',page)
        self.assertIn('id="archiveBottomBack"',page)
        self.assertIn('document.querySelector("a.fixed-home").hidden=!home',page)
        self.assertIn('if(history.state?.archive===archiveTag){restoreArchive(history.state)}',page)
    def test_script_syntax(self):
        page=(ROOT/"spillere.html").read_text()
        subprocess.run(["node","--check"],input=page.split("<script>",1)[1].split("</script>",1)[0],text=True,check=True)
