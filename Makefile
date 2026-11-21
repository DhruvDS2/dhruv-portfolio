.PHONY: install dev build start typecheck check clean

install:   ## Install all workspace dependencies
	npm install

dev:       ## Run the site locally at http://localhost:3000
	npm run dev

build:     ## Production build of the site
	npm run build

start:     ## Serve the production build
	npm run start

typecheck: ## TypeScript check, no emit
	npm run typecheck

check:     ## Typecheck + build (run before every push)
	npm run check

clean:     ## Remove build output and installed modules
	rm -rf node_modules apps/*/node_modules packages/*/node_modules apps/web/.next
