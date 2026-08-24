#!/bin/bash

# Zip lambda functions for deployment
echo ""
echo "**** Removing old zip files if any **** "

rm -rf *.zip
sleep 3

cd Lambda/ || exit
zip -r omniDesktopLambdas.zip functions/
mv omniDesktopLambdas.zip ../
cd ..

echo ""
echo "**** Preparing Layer Zip ****"

sleep 3
# Prepare Layer Zip
cd lambda-layer/layers/customerrds/nodejs/node_modules/rds/ || exit
rm -rf node_modules/ package-lock.json
npm cache clean --force
npm install --registry https://registry.npmmirror.com --force
# npm install --force
cd ../../../
zip -r omniDesktopLambdaLayer.zip nodejs/
mv  omniDesktopLambdaLayer.zip ../../../

echo ""
echo "**** Done ****"