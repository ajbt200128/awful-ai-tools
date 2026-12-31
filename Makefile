.PHONY: build check package preview
build check:
	python3 tools/build.py

package:
	python3 tools/build.py --package

preview: build
	python3 -m http.server --bind 127.0.0.1 --directory public 8000
