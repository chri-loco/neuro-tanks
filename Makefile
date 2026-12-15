.PHONY: help install dev build preview test lint format typecheck depcruise train study readme gif

help:  ## List targets
	@echo "install     install dependencies with pnpm (store on D:)"
	@echo "dev         game on http://localhost:5173 (Vite, hot reload)"
	@echo "build       production build of the game in dist/"
	@echo "preview     serve dist/ locally"
	@echo "test        typecheck + lint + layer rules + tests with 100% coverage + build (what CI runs)"
	@echo "lint        ESLint (strict-type-checked, TSDoc) + Prettier check"
	@echo "format      Prettier write + ESLint fix"
	@echo "typecheck   tsc strict"
	@echo "depcruise   layer import rules"
	@echo "train       train networks on every core (RUN=<name>)"
	@echo "study       every training run, eval, difficulties, benchmark (hours)"
	@echo "readme      check every README number against evals/results"
	@echo "gif         record the README animation (headless Chromium)"

install:
	pnpm install

dev:
	pnpm dev

build:
	pnpm build

preview: build
	pnpm preview

test:
	pnpm check
	pnpm build

lint:
	pnpm lint

format:
	pnpm format

typecheck:
	pnpm typecheck

depcruise:
	pnpm depcruise

RUN ?= main
train:  ## Train networks on every core (RUN=<name>)
	pnpm train -- --run $(RUN)

study:  ## Train every run of the study, then evaluate, pick difficulties, benchmark
	pnpm experiments
	pnpm eval
	pnpm difficulties
	pnpm bench

readme:  ## Check every README number against evals/results
	pnpm check-readme

gif:  ## Record the README animation (headless Chromium)
	pnpm gif
