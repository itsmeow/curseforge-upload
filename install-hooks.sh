#!/bin/bash

if [[ -f .git/hooks/pre-commit ]]; then
  echo "Pre-commit hook already exists!"
  exit 1
fi

touch .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit

cat <<EOF > .git/hooks/pre-commit
#!/bin/sh

if ! npm run build; then
  echo "There was an error while building dist/! Please fix errors before committing."
  exit 1
fi
EOF
echo "Pre-commit hook installed!"
