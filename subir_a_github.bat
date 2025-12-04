@echo off
echo ==========================================
echo   ASISTENTE DE SUBIDA A GITHUB
echo ==========================================
echo 1. Asegurate de haber creado un repositorio VACIO en GitHub.
echo 2. Copia la URL (ej. https://github.com/usuario/repo.git).
echo.
set /p REPO_URL="Pega la URL del repositorio aqui: "

git init
git add .
git commit -m "Initial commit: Optica Centro Visual V3.3"
git branch -M main
git remote add origin %REPO_URL%

echo Intentando subir...
git push -u origin main

if %errorlevel% neq 0 (
    echo.
    echo [!] ALERTA: El repositorio remoto ya tiene archivos (quizas un README creado al inicio).
    echo.
    set /p FORCE="¿Quieres forzar la subida y SOBRESCRIBIR el remoto? (S/N): "
    if /i "%FORCE%"=="S" (
        git push -f origin main
    )
)

echo.
echo ¡Proceso finalizado! Ve a Settings -> Pages en tu repositorio.
pause
