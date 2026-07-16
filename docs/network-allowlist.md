# Network Allowlist

Outbound hosts the OpenWhispr desktop app contacts. For firewall, proxy, and
DNS filter configuration.

All connections are client-initiated over TLS. No inbound ports. Dictation
itself is fully local: after the Whisper model and optional CUDA binary are
downloaded, the app makes no network connections.

## Required for model and binary downloads

Contacted only when the user downloads a Whisper model or the optional CUDA
whisper-server binary from Settings.

| Host                                                    | Protocol | Port | Purpose                                             |
| ------------------------------------------------------- | -------- | ---- | ---------------------------------------------------- |
| `huggingface.co`                                        | HTTPS    | 443  | Whisper GGML model downloads.                        |
| `cdn-lfs.huggingface.co`, `cdn-lfs-us-1.huggingface.co` | HTTPS    | 443  | HuggingFace large-file CDN (LFS-backed model files). |
| `api.github.com`, `github.com`, `objects.githubusercontent.com` | HTTPS | 443 | CUDA whisper-server binary (GitHub releases).  |

## Notes

- The app uses Electron's network stack, which honors system proxy settings
  (macOS System Settings, Windows Internet Options / WPAD) and PAC scripts.
- Connections fail with `ENOTFOUND` if DNS is filtered, `ECONNREFUSED` /
  `ETIMEDOUT` if a firewall blocks the host, and `CERT_HAS_EXPIRED` /
  `UNABLE_TO_VERIFY_LEAF_SIGNATURE` if a TLS-intercepting proxy is in the
  path without its root certificate trusted by the OS.
- IP-pinning is not supported. The hosts above resolve to provider-managed
  IPs that change without notice.

## How to test

Run from a machine on the same network as the user. A successful response
(any HTTP status, including `401`) confirms the network path works.

```sh
curl -v -I https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin
curl -v https://api.github.com/repos/OpenWhispr/openwhispr/releases/latest
```

If a request returns `Could not resolve host`, the DNS layer (resolver,
filter, or ad blocker) is blocking the domain. If it hangs or returns
`Connection refused`, a firewall is blocking the port. If it returns a TLS
error, a proxy is intercepting the connection without a trusted root.
