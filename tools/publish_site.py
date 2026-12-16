# Met le site en ligne : reconstruit « site/ » puis l'envoie sur la branche « gh-pages » de GitHub,
# celle que GitHub Pages affiche. La branche « main » garde le projet complet et n'est pas modifiée.
# Usage : python tools/publish_site.py
import os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SITE = os.path.join(ROOT, "site")
REF = "refs/heads/gh-pages"

subprocess.run([sys.executable, os.path.join(HERE, "build_site.py")], check=True)
open(os.path.join(SITE, ".nojekyll"), "w").close()  # GitHub sert les fichiers tels quels

with tempfile.TemporaryDirectory() as tmp:
    # index temporaire : la branche en cours et ses fichiers ne bougent pas
    env = {**os.environ, "GIT_INDEX_FILE": os.path.join(tmp, "index"),
           "GIT_DIR": os.path.join(ROOT, ".git"), "GIT_WORK_TREE": SITE}

    def git(*args, check=True):
        r = subprocess.run(["git", *args], cwd=SITE, env=env, stdout=subprocess.PIPE, text=True)
        if check and r.returncode:
            sys.exit(f"Échec de : git {' '.join(args)}")
        return r.stdout.strip()

    git("add", "-A", "-f", ".")
    tree = git("write-tree")
    parent = git("rev-parse", "-q", "--verify", REF, check=False)
    if not parent or git("rev-parse", f"{parent}^{{tree}}") != tree:
        commit = git("commit-tree", tree, *(["-p", parent] if parent else []), "-m", "Mise en ligne du site")
        git("update-ref", REF, commit)
    git("push", "origin", f"{REF}:{REF}")
print("Envoyé. GitHub Pages met le site à jour en une ou deux minutes.")
