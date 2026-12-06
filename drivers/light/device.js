'use strict';

const BaseDevice = require('../basedevice');
const colorsys = require('../../lib/colorsys.js');

const CAPABILITIES_SET_DEBOUNCE = 100;

class LightDevice extends BaseDevice {

    async onInit() {
        this._settings = this.getSettings();
        await super.onInit();

        // mode lists
        this.effects = [];

        this._minMireds = 0;
        this._maxMireds = 0;
        this._minKelvin = 0;
        this._maxKelvin = 0;
        this._tempType = 'M'; // M = mireds, K = Kelvin

        this.registerMultipleCapabilityListener(this.getCapabilities(), async (value, opts) => {
            await this._onCapabilitiesSet(value, opts)
        }, CAPABILITIES_SET_DEBOUNCE);

    }

    async updateCapabilities(){
        // Add new capabilities (if not already added)
        try{
            if (!this.hasCapability('button.reconnect'))
            {
            await this.addCapability('button.reconnect');
            }
        }
        catch(error){
            this.error("Error adding capability: "+error.message);
        }
    }

    getPowerEntityId(){
        try{
            let powerSetting = this._settings.power_entity; 
            if (this._settings.add_power_entity && powerSetting && powerSetting != "" ){
                return powerSetting;
            }
            else{
                let entityId = "sensor." + this.entityId.split('.')[1] + "_power"; 
                return entityId;
            }
        }
        catch(error){
            this.error("Error getting power entity ID for device "+this.entityId);
            return null;
        }
    }

    // Entity update ============================================================================================
    async onEntityUpdate(data) {
        await super.onEntityUpdate(data);

        if(data==null || data.entity_id != this.entityId){
            return;
        }
        try {

            // this.log("Light update from HA: ");
            // this.log(JSON.stringify(data, null, "  "));

            if ( data.attributes.min_color_temp_kelvin !== undefined && data.attributes.max_color_temp_kelvin !== undefined ){
                this._minKelvin = data.attributes["min_color_temp_kelvin"] || 0;
                this._maxKelvin = data.attributes["max_color_temp_kelvin"] || 0;
                this._tempType = 'K';                
            }
            else{
                this._minMireds = data.attributes["min_mireds"] || 0;
                this._maxMireds = data.attributes["max_mireds"] || 0;
                this._tempType = 'M';
            }

            if ( data.attributes.effect_list ){
                this.effects = data.attributes.effect_list;
            } 

            let lightOn;
            if (data.state == "on"){
                lightOn = true;
                await this.setCapabilityValue("onoff", true);
            };
            if (data.state == "off"){
                lightOn = false;
                await this.setCapabilityValue("onoff", false);
            };

            if(lightOn) {

                if(this.hasCapability("dim")) {
                    let brightness = data.attributes["brightness"]; // 0..255 -> 0..1
                    if(brightness != 0) {
                        await this.setCapabilityValue("dim", 1.0 / 255 * brightness);
                        // .catch(error => {
                        //     this.error("Device "+this.getName()+": Error set dim capability, brightness value: "+brightness+" Error: "+error.message);
                        // });
                    }
                }

                let hasLightMode = this.hasCapability("light_mode");
                let hs = null;
    
                if(this.hasCapability("light_hue")) {
                    hs = data.attributes["hs_color"];
                    if(hs) {
                        let hue = 1.0 / 360.0 * hs[0]; // 0..360 -> 0..1
                        let sat = 1.0 / 100.0 * hs[1]; // 0..100 -> 0..1
    
                        await this.setCapabilityValue("light_hue", hue);
                            // .catch(error => {
                            //     this.error("Device "+this.getName()+": Error set hue capability, value: "+hue+" Error: "+error.message);
                            // });
                        await this.setCapabilityValue("light_saturation", sat)
                            // .catch(error => {
                            //     this.error("Device "+this.getName()+": Error set light_saturation capability, value: "+sat+" Error: "+error.message);
                            // });
                    }
                }
    
                if(this.hasCapability("light_temperature")) {
                    let temperature = 0;
                    if (this._tempType == 'K') {
                        temperature = data.attributes["color_temp_kelvin"];
                    }
                    else{
                        temperature = data.attributes["color_temp"];
                    }
                    if(temperature) {
                        let temp = 0;
                        if (this._tempType == 'K') {
                            temp = (this._maxKelvin - temperature) / (this._maxKelvin - this._minKelvin);
                            temp = Math.max(0, Math.min(1, temp));
                        }
                        else{
                            temp = 1.0 / (this._maxMireds - this._minMireds) * (temperature - this._minMireds);
                        }
                        await this.setCapabilityValue("light_temperature", temp);
                            // .catch(error => {
                            //     this.error("Device "+this.getName()+": Error set light_temperature capability, value: "+temp+" Error: "+error.message);
                            // });
                    }
                }
    
                if(hasLightMode) {
                    let light_mode = data.attributes["color_mode"];
                    
                    await this.setCapabilityValue("light_mode", light_mode === 'color_temp' ? "temperature": "color");
                        // .catch(error => {
                        //     this.error("Device "+this.getName()+": Error set light_mode capability, value: "+hs+" Error: "+error.message);
                        // });
                }
            }
        }
        catch(error) {
            this.error("Device update error: "+ error.message);
        }
    }

    // Capabilities ============================================================================================
    // async _onCapabilityOnoff( value, opts ) {
    //     await this._client.turnOnOff(this.entityId, value);
    // }

    _getCapabilityUpdate(valueObj, capability) {
        let value = valueObj[capability];
        if(typeof value === 'undefined') value = this.getCapabilityValue(capability)
        return value;
    }

    _hasCapabilityUpdate(valueObj, capability) {
        let value = valueObj[capability];
        return(typeof value !== 'undefined');
    }

    async _onCapabilitiesSet(valueObj, optsObj) {
        try{
            // read duration value
            let duration = null;
            if (valueObj && valueObj.duration){
                duration = valueObj.duration / 1000;
            }
            if (optsObj){
                Object.keys(optsObj).forEach(id => {
                    if (optsObj[id] && optsObj[id].duration){
                        duration = optsObj[id].duration / 1000;
                    }
                });
            }
            
            if (valueObj["button.reconnect"]){
                await this.clientReconnect();   
                return;       
            }

            if( typeof valueObj.dim === 'number' ) {
                if (valueObj.dim > 0){
                    valueObj["onoff"] = true;
                }
            }

            let lightOn = this._getCapabilityUpdate(valueObj, "onoff");

            let data = {
                entity_id: this.entityId
            };

            if(lightOn) {

                if(this.hasCapability("dim")) {
                    let bri = this._getCapabilityUpdate(valueObj, "dim");
                    data["brightness"] = bri * 255.0;
                    if(bri != this.getCapabilityValue("dim")) {
                        await this.setCapabilityValue("dim", bri);
                    }
                }

                let lightModeUpdate = null;

                if( this._hasCapabilityUpdate(valueObj, "light_hue") || 
                    this._hasCapabilityUpdate(valueObj, "light_saturation")) {

                    lightModeUpdate = "color";

                    let hue = this._getCapabilityUpdate(valueObj, "light_hue");
                    let sat = this._getCapabilityUpdate(valueObj, "light_saturation");

                    if( hue != this.getCapabilityValue("light_hue") ||
                         sat != this.getCapabilityValue("light_saturation")) {

                        data["hs_color"] = [
                            hue * 360.0,
                            sat * 100.0
                        ]

                        await this.setCapabilityValue("light_hue", hue);
                        await this.setCapabilityValue("light_saturation", sat);
                }
        
                } 
                else if(this._hasCapabilityUpdate(valueObj, "light_temperature")) {
                    lightModeUpdate = "temperature";

                    let tmp = this._getCapabilityUpdate(valueObj, "light_temperature");

                    if(tmp != this.getCapabilityValue("light_temperature")) {
                        if ( this._tempType == 'K') {
                            data["color_temp_kelvin"] = this._maxKelvin - tmp * (this._maxKelvin - this._minKelvin);
                            // 0 is not allowed (division/0 at HA service call)
                            if (data["color_temp_kelvin"] == 0){
                                data["color_temp_kelvin"] = 1;
                            }
                        }
                        else{
                            data["color_temp"] = ((this._maxMireds - this._minMireds) * tmp) + this._minMireds;
                        }

                        await this.setCapabilityValue("light_temperature", tmp);
                    }
                }

                if(lightModeUpdate && this.hasCapability("light_mode")) {
                    await this.setCapabilityValue("light_mode", lightModeUpdate);
                }
            }
            if (duration != null){
                data["transition"] = duration;
                // If switch off with duration, this will result in a dim to 0. Update device, too
                // if (!lightOn){
                //     await this.setCapabilityValue("dim", 0);
                // }
            }
            await this._client.updateLight(lightOn, data);
        }
        catch(error) {
            let errormsg;
            if (error.message != undefined){
                errormsg = error.message;
            }
            else{
                errormsg = error;
            }
            this.error("CapabilitiesUpdate error: "+ errormsg);
        }
    
    }

    // Flow autocomplete ============================================================================================
	async getAutocompleteLightEffectList(){
		let result = [];
		for (let i=0; i<this.effects.length; i++){
			result.push({
				id: this.effects[i],
				name: this.effects[i]
			})
		}
		return result;
	}


    // Flow actions ============================================================================================
    async setHue(args){
        await this._onCapabilitiesSet(args, null);
    }

    async setColor(args){
        let hsv = colorsys.hex2Hsv(args.light_color);
        // this.log(hsv);
        let value = {
            "light_hue": hsv.h / 360,
            "light_saturation": hsv.s / 100,
            "dim": hsv.v / 100
        };
        if (args.duration != undefined){
            value["duration"] = args.duration; 
        }
        // this.log(value);
        await this._onCapabilitiesSet(value, null);
    }

    async setColorName(args){
        let color = args.light_color_name.color;
        let hsv = colorsys.hex2Hsv(color);
        // this.log(hsv);
        let value = {
            "light_hue": hsv.h / 360,
            "light_saturation": hsv.s / 100,
            "dim": hsv.v / 100 
        };
        if (args.dim != undefined){
            value.dim = args.dim; 
        }
        if (args.duration != undefined){
            value["duration"] = args.duration; 
        }
        // this.log(value);
        await this._onCapabilitiesSet(value, null);
    }

    async setTemperature(args){
        this._onCapabilitiesSet(args, null);
    }

    async setTemperatureRelative(args){
        if (args.light_temperature_rel){
            let lightTemperature = this.getCapabilityValue('light_temperature');
            lightTemperature += args.light_temperature_rel;
            if (lightTemperature > 1){
                lightTemperature = 1;
            } 
            if (lightTemperature < 0){
                lightTemperature = 0;
            } 
            args["light_temperature"] = lightTemperature;
            await this._onCapabilitiesSet(args, null);
        }
    }

    async setEffect(args){
        let data = {
            entity_id: this.entityId,
            effect: args.light_effect.id
        };
        await this._client.updateLight(true, data);
    }

    // Settings ================================================================================================
    async onSettings(settings){
        super.onSettings(settings);

        try {
            this._settings = settings.newSettings;
            await this.connectPowerEntity();
        }
        catch(error) {
            this.error("onSettings error: "+ error.message);
        }
    }

    // async _onSettingsChanged(){
    //     await this.connectPowerEntity();
    // }
}

module.exports = LightDevice;