import json,subprocess,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class ProgramMatchResults(unittest.TestCase):
    def test_saved_results(self):
        js=(ROOT/"app/app.js").read_text()
        helper=js[js.index("function programMatchResult_"):js.index("function programCard_")]
        script=helper+"""
const rows=[{week:49,match:"A – B",result:"0-0"},{week:"49",match:"A - B",result:"0 – 0"},{week:48,match:"A – B",result:"2-1"},{week:49,match:"C – D",result:""},{week:49,match:"E – F",result:"2-1"},{week:49,match:"E – F",result:"1-2"}];
console.log(JSON.stringify([programMatchResult_(rows,49,"A – B"),programMatchResult_(rows,48,"A – B"),programMatchResult_(rows,49,"C – D"),programMatchResult_(rows,49,"B – A"),programMatchResult_(rows,49,"E – F")]));
"""
        self.assertEqual(json.loads(subprocess.check_output(["node","-e",script],text=True)),["0–0","2–1","","",""])
    def test_card_uses_saved_results(self):
        js=(ROOT/"app/app.js").read_text()
        self.assertIn("programMatchResult_(savedEntries,x.w,m)",js)
        self.assertIn('status.kind!=="upcoming"',js)
        self.assertIn("Resultat ikke registreret",js)
