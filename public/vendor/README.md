# vendor: outside libraries kept as this app's own files

Nothing in this app is loaded from an outside server at run time. Each file below is the unchanged file from its
official npm package, at the version the app was tested with. Checked on 25 Dec 2026: the package was downloaded
from the npm registry, its sha512 matched the hash npm publishes and npm's registry signature verified, and the
file was copied out byte for byte.

| File | Package and version | File inside the package | Bytes | SHA-256 | Licence | Used by |
|---|---|---|---|---|---|---|
| `supabase-js-2.120.0.js` | `@supabase/supabase-js@2.120.0` | `dist/umd/supabase.js` | 222,811 | `41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474` | MIT (`supabase-js-LICENSE.txt`) | meshari-auth.js (every app start) |

npm's published hash of each package (the `dist.integrity` value):

- `@supabase/supabase-js@2.120.0`: `sha512-OYTEJXaNElU3rx1lyIIsaA2kiGGN0yKDCWRhoYfL528hHyHAjiHaQw8Hulte+xRTaUkYLOCs2USyaGiL9xgRlA==`

To check a file again:

```
npm view <package>@<version> dist.integrity      # npm's published hash
npm pack <package>@<version>                     # downloads the package (npm checks that hash)
tar -xzf <package>-<version>.tgz
sha256sum package/<file inside the package> vendor/<file>   # the two must be equal
```

To change a version: replace the file from the new package the same way, give it the new version in its name,
update the name where it is loaded and this table, and test before publishing.
