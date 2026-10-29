.PHONY: build test git-check
build:
	python3 tools/build.py
test:
	node tests/ui-start.test.cjs
	node tests/autostart.test.cjs
	python3 tests/helper_output_test.py
git-check:
	python3 tools/git_guard.py --staged
