package rules

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// Every line the server sends has its words in both languages: nobody should read a bare key.
func TestWords(t *testing.T) {
	const data = "../../../data/"
	keys := map[string]string{}
	add := func(glob, re string, prefix string) {
		files, _ := filepath.Glob(glob)
		for _, f := range files {
			b, err := os.ReadFile(f)
			if err != nil {
				t.Fatal(err)
			}
			for _, m := range regexp.MustCompile(re).FindAllSubmatch(b, -1) {
				keys[prefix+string(m[1])] = f
			}
		}
	}
	add("*.go", `r\.fail\(p, "(\w+)"\)`, "fail.")
	add("*.go", `"(hint\.\w+)"`, "")
	add(data+"dialogs/*.json", `"((?:scene|vira|note|look|hear)\.[\w.]+)"`, "")
	add(data+"chapters/*.json", `"((?:scene|vira|hint)\.[\w.]+)"`, "")
	// These keys are formatted at runtime, out of reach of the literal scan.
	for _, id := range []int{2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16} {
		keys[fmt.Sprintf("hint.night_%d", id)] = "early.go, late.go"
	}
	for i := range partPlaces {
		for _, label := range []string{"name", "effect"} {
			keys[fmt.Sprintf("night.up%d.%s", 40+i, label)] = "parts.go"
		}
	}
	_, r := newGame(t, 1)
	for _, q := range r.ch.Quests {
		keys["quest."+q.key], keys["quest."+q.key+".hint"] = "quests", "quests"
	}
	if len(keys) < 100 {
		t.Fatalf("only %d keys found", len(keys))
	}
	for _, l := range []string{"uk", "ru"} {
		words := map[string]any{}
		files, _ := filepath.Glob(data + "i18n/" + l + "/*.json")
		for _, f := range files {
			b, _ := os.ReadFile(f)
			if err := json.Unmarshal(b, &words); err != nil {
				t.Fatal(f, err)
			}
		}
		for k, f := range keys {
			if words[k] == nil || words[k] == "" {
				t.Errorf("%s: no words for %s from %s", l, k, f)
			}
		}
	}
	t.Logf("%d keys", len(keys))
}
