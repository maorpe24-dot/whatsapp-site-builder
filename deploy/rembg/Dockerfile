# Free, self-hosted background removal (rembg, MIT) used for "white background" photo edits.
FROM python:3.12-slim
RUN pip install --no-cache-dir "rembg[cpu,cli]==2.0.89"
# isnet-general-use: Apache-2.0 weights, fine for commercial use (the default bria model is not).
RUN rembg d isnet-general-use
EXPOSE 7000
CMD ["rembg", "s", "--host", "0.0.0.0", "--port", "7000"]
