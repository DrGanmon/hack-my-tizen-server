.PHONY: build test git-check audit
build:
	python3 tools/build.py
test:
	node tests/ui-start.test.cjs
	python3 tests/helper_output_test.py
	node tests/capture-compat.test.cjs
	node tests/plugins.test.cjs
	node tests/ws.test.cjs
	node tests/tasks.test.cjs
git-check:
	python3 sdk/tools/git_guard.py --staged
audit:
	python3 sdk/tools/security_audit.py
