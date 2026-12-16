package main

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed all:web
var embeddedWeb embed.FS

func newStaticHandler() http.Handler {
	sub, err := fs.Sub(embeddedWeb, "web")
	if err != nil {
		panic(err)
	}
	fileServer := http.FileServer(http.FS(sub))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := path.Clean("/" + r.URL.Path)

		if strings.HasPrefix(p, "/cgi-bin/") {
			writeJSONStatus(w, http.StatusNotFound, map[string]any{"success": false, "error": "not_found"})
			return
		}

		// Serve static assets with immutable caching; index.html with no-cache
		if strings.HasPrefix(p, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			fileServer.ServeHTTP(w, r)
			return
		}

		// Try exact file or directory index.html inside embedded FS
		trimmed := strings.TrimPrefix(p, "/")
		if trimmed == "" {
			trimmed = "index.html"
		}
		if f, err := sub.Open(trimmed); err == nil {
			stat, _ := f.Stat()
			_ = f.Close()
			if stat != nil && !stat.IsDir() {
				if strings.HasSuffix(trimmed, ".html") {
					w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
				}
				fileServer.ServeHTTP(w, r)
				return
			}
			// Directory with index.html
			if idx, err2 := sub.Open(path.Join(trimmed, "index.html")); err2 == nil {
				_ = idx.Close()
				w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
				fileServer.ServeHTTP(w, r)
				return
			}
		}

		// SPA fallback to root index.html
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if data, err := fs.ReadFile(sub, "index.html"); err == nil {
			_, _ = w.Write(data)
			return
		}
		http.NotFound(w, r)
	})
}
