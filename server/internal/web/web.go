// Package web holds the built client. tools/host.sh puts it into dist before the build.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var files embed.FS

func Files() fs.FS {
	f, _ := fs.Sub(files, "dist")
	return f
}
