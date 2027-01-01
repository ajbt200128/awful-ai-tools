# Awful AI Tools

What coding agents send by default and what they still send after you opt out. The [U.S. survey](https://awfulaitools.com/) has 16 client reports, with pinned releases, request excerpts and offline tests.

- [Read the post](https://awfulaitools.com/blog)
- [Compare fields by client](https://awfulaitools.com/metadata)
- [See which apps read other tools’ files and processes](https://awfulaitools.com/access)

The site is built from [Org files](index.org). Edit the [reports](reports/), check the [release ledger](artifacts.csv) or [submit a finding](CONTRIBUTING.org).

## Build locally

Use GNU Make, Emacs with Org and Python 3.12 or newer. The build runs offline.

`make check` builds the site and checks internal links. `make preview` serves it at <http://127.0.0.1:8000>. `make package` produces a ZIP of the static site.

Austin Theriault · [austin@awfulaitools.com](mailto:austin@awfulaitools.com)
