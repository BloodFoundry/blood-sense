# Compiler integration

The TypeScript server validates tool arguments and calls Blood in the selected project. The native Blood parser reads a JSON envelope from stdin, keeps the original diagnostic text and adds locations and type details. A tool error means the request could not be completed. A rejected program is a successful request with `ok: false`.
