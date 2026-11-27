# Third-party notices

Dreikanter Camera's own source is MIT-licensed (see `LICENSE`).

## Microsoft Edge WebView2

The Windows portable shell uses the Microsoft Edge WebView2 SDK managed DLLs
that are checked into `platform/desktop/lib` for build convenience:

- `Microsoft.Web.WebView2.Core.dll`
- `Microsoft.Web.WebView2.WinForms.dll`
- `WebView2Loader.dll`

These files are © Microsoft Corporation and are redistributed under the
Microsoft WebView2 SDK license terms. The WebView2 Runtime itself is supplied
by Microsoft Edge / Windows and is not bundled here.

License information: <https://aka.ms/WebView2License>

## Sample photographs

- Ansel Adams, *The Tetons and the Snake River* — U.S. National Archives, public domain.
- NASA / Apollo 17, *The Blue Marble* — public domain.
- National Park Service, *Saguaro National Park at sunset* — public domain.

See `docs/PLACES.md` for details.

## Fonts and icons

No webfonts are bundled. The interface uses system UI fonts. Icons were drawn
for this project as inline SVG. No icon library is included.

## JavaScript dependencies

None. The application runs as native ES modules without a bundler or package
dependencies. The development tools use Node.js built-ins only.

## Built-in LUTs

The five `.cube` files in `luts/` were generated deterministically by
`tools/make-assets.py`. They are original colour transforms, not scans of
commercial film stocks or third-party LUT products.
