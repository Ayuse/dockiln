// A local test sink. Accepts a message and reports whether it included a PDF.
import net from "node:net";
net
  .createServer((socket) => {
    socket.setEncoding("utf8");
    socket.write("220 fixture ESMTP\r\n");
    let buffer = "",
      body = "",
      collecting = false;
    socket.on("data", (chunk) => {
      buffer += chunk;
      let cut;
      while ((cut = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        if (collecting) {
          if (line !== ".") {
            if (body.length < 2000000) body += line + "\n";
            continue;
          }
          collecting = false;
          console.log(
            /application\/pdf/i.test(body) && body.includes("JVBER")
              ? "PDF attachment received"
              : "Missing PDF",
          );
          socket.write("250 accepted\r\n");
        } else if (/^EHLO|^HELO/i.test(line)) socket.write("250 fixture\r\n");
        else if (/^DATA/i.test(line)) {
          collecting = true;
          socket.write("354 continue\r\n");
        } else if (/^QUIT/i.test(line)) {
          socket.end("221 bye\r\n");
        } else socket.write("250 ok\r\n");
      }
    });
  })
  .listen(2525, "0.0.0.0");
