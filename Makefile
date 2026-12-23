.DEFAULT_GOAL := check

export NODE_IMAGE SHELLCHECK_IMAGE
export CHECK_ADMISSION CHECK_TIMEOUT_SECONDS CHECK_CPUS CHECK_MEMORY CHECK_NOFILE CHECK_SCRATCH_SIZE CHECK_WORK_SIZE CHECK_TMP_SIZE

.PHONY: check lint test build pack

check lint build:
	@./tests/container/check-stock $@

# ARGS passes test files and node --test options, such as ARGS="node/tests/draw.test.mjs".
test:
	@./tests/container/check-stock test $(ARGS)

# The release files of the committed HEAD, written to the empty directory OUT.
pack:
	@node scripts/pack.mts $(if $(OUT),"$(OUT)")
