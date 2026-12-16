# tools/package-railway.sh assembles the small build context and Linux binary.
FROM alpine:3.23
WORKDIR /app
COPY harbor /app/harbor
COPY Web/ /app/Web/
ENTRYPOINT ["/app/harbor"]
