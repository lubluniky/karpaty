// Package web holds the built client. tools/host.sh puts it into site before the build.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:site
var files embed.FS

func Files() fs.FS {
	f, _ := fs.Sub(files, "site")
	return f
}
