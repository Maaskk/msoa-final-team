FROM node:24-bookworm-slim
WORKDIR /app
ENV CONTAINER_MODE=1 KEY_DIR=/run/identity DATA_DIR=/data
RUN mkdir /data && chown node:node /data
COPY *.mjs ./
COPY storefront/ storefront/
RUN chmod -R a+rX /app
USER node
EXPOSE 8080
CMD ["node","--no-warnings","index.mjs"]
