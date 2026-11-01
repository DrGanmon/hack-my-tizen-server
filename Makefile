.PHONY: build test git-check
build:
	python3 tools/build.py
test:
	node tests/ui-start.test.cjs
	python3 tests/helper_output_test.py
	node tests/capture-compat.test.cjs
	node tests/plugins.test.cjs
	node tests/ws.test.cjs
	node tests/tasks.test.cjs
test-hdr-auto:
	python3 tests/hdr_auto_test.py
test-hdr:
	python3 tests/hdr_lut_test.py
test-flat:
	python3 tests/flat_image_test.py
	python3 tests/yuv_planes_test.py
git-check:
	python3 tools/git_guard.py --staged
test-hdr-separated:
	python3 tests/hdr_separated_test.py
