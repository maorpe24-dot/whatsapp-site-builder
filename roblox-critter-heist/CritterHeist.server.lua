--[[
	CRITTER HEIST - an original Roblox "collect, earn and steal" game.

	HOW TO USE: put this file in ONE Script inside ServerScriptService.
	Put CritterHeistClient.client.lua in a LocalScript inside StarterPlayer > StarterPlayerScripts.
	Fill in your Game Pass / Developer Product IDs below (0 = not set up yet).

	The loop:
	  * Funny critters ride a conveyor belt in the middle. Buy them with money.
	  * Critters in your base make money every second. Step on the green pad to collect it.
	  * Sneak into other bases and steal their critters! Carry them home to keep them.
	  * Step on the red pad to lock your base for a minute so nobody can steal.
	  * Every 15 minutes: LUCKY RAIN - rare critters show up far more often.
	  * Rebirth: start over with +50% money forever.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local MarketplaceService = game:GetService("MarketplaceService")
local DataStoreService = game:GetService("DataStoreService")
local PolicyService = game:GetService("PolicyService")
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")
local Lighting = game:GetService("Lighting")

---------------------------------------------------------------------------
-- SHOP: paste your IDs from the Creator Dashboard here (0 = not set up yet)
---------------------------------------------------------------------------
local GAME_PASSES = {
	VIP = 0, -- 2x money forever
	EXTRA_SLOTS = 0, -- +4 critter slots
	SUPER_LOCK = 0, -- base lock lasts 2 minutes instead of 1
	SPEED = 0, -- run faster
}
local PRODUCTS = {
	MONEY_SMALL = 0, -- 5 minutes of income
	MONEY_MEDIUM = 0, -- 30 minutes of income
	MONEY_LARGE = 0, -- 3 hours of income
	SHIELD = 0, -- nobody can steal from you for 15 minutes
	SERVER_LUCK = 0, -- 2x luck for the whole server for 15 minutes
}

local SHOP_TEXT = {
	VIP = { "VIP", "2x money from every critter, forever", 1 },
	EXTRA_SLOTS = { "+4 Critter Slots", "Room for 12 critters instead of 8", 2 },
	SPEED = { "Speed Boots", "Run much faster - great for stealing and escaping", 3 },
	SUPER_LOCK = { "Super Lock", "Your base lock lasts 2 minutes instead of 1", 4 },
	SERVER_LUCK = {
		"Server Luck x2",
		"For 15 minutes Epic, Legendary, Mythic and Secret critters show up 2x more often on the belt for EVERYONE. Current odds are shown in the Odds window.",
		5,
	},
	SHIELD = { "Steal Shield", "Nobody can steal from your base for 15 minutes", 6 },
	MONEY_SMALL = { "Money Bag", "5 minutes of your income (at least 1K)", 7 },
	MONEY_MEDIUM = { "Money Chest", "30 minutes of your income (at least 10K)", 8 },
	MONEY_LARGE = { "Money Vault", "3 hours of your income (at least 100K)", 9 },
}

---------------------------------------------------------------------------
-- Game settings
---------------------------------------------------------------------------
local STARTING_MONEY = 100
local BASE_SLOTS = 8
local EXTRA_SLOTS = 4
local LOCK_SECONDS = 60
local SHIELD_SECONDS = 15 * 60
local LUCK_BOOST_SECONDS = 15 * 60
local LUCKY_RAIN_EVERY = 15 * 60 -- seconds between free Lucky Rain events
local LUCKY_RAIN_LENGTH = 2 * 60
local LUCKY_RAIN_LUCK = 3
local REBIRTH_BASE_COST = 1000000
local SELL_RATE = 0.5
local CONVEYOR_SPEED = 4.5
local WALK_SPEED, FAST_SPEED = 16, 26
local CARRY_SPEED, FAST_CARRY_SPEED = 11, 17

local RARITIES = {
	{ name = "Common", weight = 60, scale = 1.0, color = Color3.fromRGB(210, 210, 210) },
	{ name = "Rare", weight = 25, scale = 1.1, color = Color3.fromRGB(80, 160, 255) },
	{ name = "Epic", weight = 10, scale = 1.25, color = Color3.fromRGB(180, 90, 255) },
	{ name = "Legendary", weight = 4, scale = 1.4, color = Color3.fromRGB(255, 185, 30) },
	{ name = "Mythic", weight = 0.9, scale = 1.6, color = Color3.fromRGB(255, 60, 100) },
	{ name = "Secret", weight = 0.1, scale = 1.85, color = Color3.fromRGB(255, 255, 255) },
}
local LUCK_FROM_RARITY = 3 -- luck multiplies the odds of Epic and above

local CRITTERS = {
	{ name = "Pebble Pup", rarity = 1, price = 25, income = 1, color = Color3.fromRGB(140, 140, 145), shape = "Ball" },
	{ name = "Toast Bunny", rarity = 1, price = 60, income = 2, color = Color3.fromRGB(215, 170, 110), shape = "Block" },
	{ name = "Sock Goblin", rarity = 1, price = 120, income = 4, color = Color3.fromRGB(110, 190, 90), shape = "Ball" },
	{ name = "Muffin Mole", rarity = 1, price = 200, income = 6, color = Color3.fromRGB(130, 85, 55), shape = "Ball" },
	{ name = "Bubble Frog", rarity = 2, price = 600, income = 15, color = Color3.fromRGB(90, 220, 230), shape = "Ball" },
	{ name = "Pickle Knight", rarity = 2, price = 1200, income = 28, color = Color3.fromRGB(120, 150, 50), shape = "Block" },
	{ name = "Disco Duck", rarity = 2, price = 2500, income = 50, color = Color3.fromRGB(255, 120, 200), shape = "Ball" },
	{ name = "Jelly Dragon", rarity = 3, price = 8000, income = 140, color = Color3.fromRGB(160, 70, 230), shape = "Ball" },
	{ name = "Robo Hamster", rarity = 3, price = 15000, income = 250, color = Color3.fromRGB(190, 195, 205), shape = "Block" },
	{ name = "Pizza Wizard", rarity = 3, price = 30000, income = 450, color = Color3.fromRGB(255, 140, 40), shape = "Block" },
	{ name = "Thunder Llama", rarity = 4, price = 90000, income = 1200, color = Color3.fromRGB(255, 230, 70), shape = "Block" },
	{ name = "King Burrito", rarity = 4, price = 180000, income = 2200, color = Color3.fromRGB(200, 150, 70), shape = "Block" },
	{ name = "Ninja Penguin", rarity = 4, price = 350000, income = 4000, color = Color3.fromRGB(35, 35, 45), shape = "Ball" },
	{ name = "Galaxy Cat", rarity = 5, price = 1500000, income = 15000, color = Color3.fromRGB(60, 40, 160), shape = "Ball" },
	{ name = "Lava Shark", rarity = 5, price = 3000000, income = 28000, color = Color3.fromRGB(230, 60, 20), shape = "Block" },
	{ name = "Golden Noodle", rarity = 6, price = 25000000, income = 200000, color = Color3.fromRGB(255, 200, 40), shape = "Ball" },
	{ name = "Rainbow Yeti", rarity = 6, price = 60000000, income = 450000, color = Color3.fromRGB(245, 245, 255), shape = "Block" },
}
local CRITTER_BY_NAME = {}
local CRITTERS_BY_RARITY = {}
for _, def in CRITTERS do
	CRITTER_BY_NAME[def.name] = def
	CRITTERS_BY_RARITY[def.rarity] = CRITTERS_BY_RARITY[def.rarity] or {}
	table.insert(CRITTERS_BY_RARITY[def.rarity], def)
end

---------------------------------------------------------------------------
-- Shared objects for the client script (remotes, shop config, odds)
---------------------------------------------------------------------------
local shared = Instance.new("Folder")
shared.Name = "CritterHeist"
local notifyRemote = Instance.new("RemoteEvent")
notifyRemote.Name = "Notify"
notifyRemote.Parent = shared
local rebirthRemote = Instance.new("RemoteEvent")
rebirthRemote.Name = "Rebirth"
rebirthRemote.Parent = shared
local shopFolder = Instance.new("Folder")
shopFolder.Name = "Shop"
shopFolder.Parent = shared
for key, id in GAME_PASSES do
	local value = Instance.new("IntValue")
	value.Name = key
	value.Value = id
	value:SetAttribute("Kind", "Pass")
	value:SetAttribute("Title", SHOP_TEXT[key][1])
	value:SetAttribute("Desc", SHOP_TEXT[key][2])
	value:SetAttribute("Order", SHOP_TEXT[key][3])
	value.Parent = shopFolder
end
for key, id in PRODUCTS do
	local value = Instance.new("IntValue")
	value.Name = key
	value.Value = id
	value:SetAttribute("Kind", "Product")
	value:SetAttribute("Title", SHOP_TEXT[key][1])
	value:SetAttribute("Desc", SHOP_TEXT[key][2])
	value:SetAttribute("Order", SHOP_TEXT[key][3])
	value.Parent = shopFolder
end
local oddsFolder = Instance.new("Folder")
oddsFolder.Name = "Rarities"
oddsFolder.Parent = shared
for index, rarity in RARITIES do
	local value = Instance.new("NumberValue")
	value.Name = rarity.name
	value.Value = rarity.weight
	value:SetAttribute("Index", index)
	value:SetAttribute("Color", rarity.color)
	value.Parent = oddsFolder
end
shared:SetAttribute("LuckFromRarity", LUCK_FROM_RARITY)
shared.Parent = ReplicatedStorage

---------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------
local SUFFIXES = { "", "K", "M", "B", "T", "Qa", "Qi" }
local function fmt(n)
	n = math.floor(n)
	local value, i = n, 1
	while math.abs(value) >= 1000 and i < #SUFFIXES do
		value /= 1000
		i += 1
	end
	if i == 1 then
		return tostring(n)
	end
	local text = string.format("%.1f%s", value, SUFFIXES[i])
	text = text:gsub("%.0(%a+)$", "%1")
	return text
end

local world = Instance.new("Folder")
world.Name = "CritterHeistWorld"
world.Parent = workspace

local function newPart(props)
	local part = Instance.new("Part")
	part.Anchored = true
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Material = Enum.Material.SmoothPlastic
	local parent = props.Parent or world
	props.Parent = nil
	if props.Shape then
		part.Shape = props.Shape
		props.Shape = nil
	end
	for key, value in props do
		part[key] = value
	end
	part.Parent = parent
	return part
end

local function newLabel(parent, text, color, position, size)
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = size or UDim2.new(1, 0, 0.34, 0)
	label.Position = position or UDim2.new(0, 0, 0, 0)
	label.Font = Enum.Font.FredokaOne
	label.TextScaled = true
	label.TextColor3 = color or Color3.new(1, 1, 1)
	label.TextStrokeTransparency = 0.2
	label.Text = text
	label.Parent = parent
	return label
end

local function newBillboard(adornee, width, height, offsetY)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.new(0, width, 0, height)
	gui.StudsOffset = Vector3.new(0, offsetY, 0)
	gui.MaxDistance = 80
	gui.Adornee = adornee
	gui.Parent = adornee
	return gui
end

local function notify(player, text, color)
	notifyRemote:FireClient(player, text, color or Color3.new(1, 1, 1))
end

local function announce(text, color)
	notifyRemote:FireAllClients(text, color or Color3.fromRGB(255, 230, 120))
end

---------------------------------------------------------------------------
-- Critter models (built from parts, no assets needed)
---------------------------------------------------------------------------
local function buildCritter(def, infoText)
	local rarity = RARITIES[def.rarity]
	local s = rarity.scale
	local model = Instance.new("Model")
	model.Name = def.name

	local body = newPart({
		Name = "Body",
		Shape = def.shape == "Ball" and Enum.PartType.Ball or Enum.PartType.Block,
		Size = Vector3.new(3, 3, 3) * s,
		CanCollide = false,
		Color = def.color,
		Material = def.rarity >= 5 and Enum.Material.Neon or Enum.Material.SmoothPlastic,
		Parent = model,
	})
	model.PrimaryPart = body
	local cf = body.CFrame

	for _, side in { -1, 1 } do
		newPart({
			Name = "Eye",
			Shape = Enum.PartType.Ball,
			Size = Vector3.new(1, 1, 1) * s,
			CFrame = cf * CFrame.new(side * 0.65 * s, 0.45 * s, -1.25 * s),
			CanCollide = false,
			Color = Color3.new(1, 1, 1),
			Parent = model,
		})
		newPart({
			Name = "Pupil",
			Shape = Enum.PartType.Ball,
			Size = Vector3.new(0.5, 0.5, 0.5) * s,
			CFrame = cf * CFrame.new(side * 0.65 * s, 0.45 * s, -1.7 * s),
			CanCollide = false,
			Color = Color3.new(0, 0, 0),
			Parent = model,
		})
		newPart({
			Name = "Foot",
			Size = Vector3.new(0.9, 0.5, 1.2) * s,
			CFrame = cf * CFrame.new(side * 0.8 * s, -1.4 * s, -0.3 * s),
			CanCollide = false,
			Color = def.color:Lerp(Color3.new(0, 0, 0), 0.3),
			Parent = model,
		})
	end
	newPart({
		Name = "Mouth",
		Size = Vector3.new(1.2, 0.25, 0.2) * s,
		CFrame = cf * CFrame.new(0, -0.45 * s, -1.45 * s),
		CanCollide = false,
		Color = Color3.fromRGB(60, 20, 20),
		Parent = model,
	})

	-- Rarity decorations
	if def.rarity >= 3 then
		local hat = newPart({
			Name = "Hat",
			Size = Vector3.new(1.8, 0.9, 1.8) * s,
			CFrame = cf * CFrame.new(0, 1.9 * s, 0),
			CanCollide = false,
			Color = rarity.color,
			Material = def.rarity >= 4 and Enum.Material.Neon or Enum.Material.SmoothPlastic,
			Parent = model,
		})
		if def.rarity >= 4 then
			for _, x in { -0.7, 0, 0.7 } do
				newPart({
					Name = "CrownSpike",
					Size = Vector3.new(0.35, 0.7, 0.35) * s,
					CFrame = hat.CFrame * CFrame.new(x * s, 0.75 * s, 0),
					CanCollide = false,
					Color = rarity.color,
					Material = Enum.Material.Neon,
					Parent = model,
				})
			end
		end
	end
	if def.rarity >= 5 then
		Instance.new("Sparkles").Parent = body
		local light = Instance.new("PointLight")
		light.Color = rarity.color
		light.Range = 12
		light.Parent = body
	end
	if def.rarity == 6 then
		CollectionService:AddTag(body, "Rainbow")
	end

	local gui = newBillboard(body, 220, 80, 2.6 * s)
	gui.Name = "Info"
	newLabel(gui, def.name, Color3.new(1, 1, 1), UDim2.new(0, 0, 0, 0))
	local rarityLabel = newLabel(gui, rarity.name, rarity.color, UDim2.new(0, 0, 0.33, 0))
	rarityLabel.Name = "Rarity"
	if def.rarity == 6 then
		CollectionService:AddTag(rarityLabel, "RainbowText")
	end
	local info = newLabel(gui, infoText, Color3.fromRGB(120, 255, 120), UDim2.new(0, 0, 0.66, 0))
	info.Name = "InfoLine"

	model.Parent = world
	return model, body
end

local function newPrompt(body, kind, actionText, objectText, hold)
	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = actionText
	prompt.ObjectText = objectText
	prompt.HoldDuration = hold or 0
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt:SetAttribute("Kind", kind)
	return prompt
end

---------------------------------------------------------------------------
-- The map: grass, the conveyor in the middle and 6 bases around it
---------------------------------------------------------------------------
local oldBaseplate = workspace:FindFirstChild("Baseplate")
if oldBaseplate then
	oldBaseplate:Destroy()
end
for _, child in workspace:GetChildren() do
	if child:IsA("SpawnLocation") then
		child:Destroy()
	end
end
Lighting.ClockTime = 14

newPart({
	Name = "Grass",
	Size = Vector3.new(400, 1, 400),
	Position = Vector3.new(0, -0.5, 0),
	Color = Color3.fromRGB(95, 175, 80),
	Material = Enum.Material.Grass,
})
local conveyor = newPart({
	Name = "Conveyor",
	Size = Vector3.new(100, 1, 9),
	Position = Vector3.new(0, 0.5, 0),
	Color = Color3.fromRGB(45, 45, 55),
})
for _, z in { -5, 5 } do
	newPart({
		Name = "Rail",
		Size = Vector3.new(100, 1.2, 1),
		Position = Vector3.new(0, 1.1, z),
		Color = Color3.fromRGB(255, 200, 40),
		Material = Enum.Material.Neon,
	})
end
local conveyorSign = newPart({
	Name = "ConveyorSign",
	Size = Vector3.new(1, 1, 1),
	Position = Vector3.new(0, 14, 0),
	Transparency = 1,
	CanCollide = false,
})
local conveyorSignGui = newBillboard(conveyorSign, 420, 90, 0)
conveyorSignGui.MaxDistance = 200
local conveyorTitle = newLabel(conveyorSignGui, "CRITTER BELT", Color3.fromRGB(255, 230, 90), nil, UDim2.new(1, 0, 0.6, 0))
local conveyorSub = newLabel(
	conveyorSignGui,
	"Buy critters here!",
	Color3.new(1, 1, 1),
	UDim2.new(0, 0, 0.6, 0),
	UDim2.new(1, 0, 0.4, 0)
)

local spawnLocation = Instance.new("SpawnLocation")
spawnLocation.Anchored = true
spawnLocation.CanCollide = false
spawnLocation.Transparency = 1
spawnLocation.Duration = 0
spawnLocation.Size = Vector3.new(6, 0.2, 6)
spawnLocation.Position = Vector3.new(0, 0.1, 16)
spawnLocation.Parent = world

local PLOT_POSITIONS = {
	Vector3.new(-55, 0, 48),
	Vector3.new(0, 0, 48),
	Vector3.new(55, 0, 48),
	Vector3.new(-55, 0, -48),
	Vector3.new(0, 0, -48),
	Vector3.new(55, 0, -48),
}
local PAD_SPOTS = {}
for _, z in { 2, 9, 16 } do
	for _, x in { -13.5, -4.5, 4.5, 13.5 } do
		table.insert(PAD_SPOTS, Vector3.new(x, 0, z))
	end
end

local plots = {}
local profiles = {} -- [player] = profile
local onBarrierTouched, onCollectTouched, onLockTouched -- defined below

local function buildPlot(index, position)
	local cf = CFrame.lookAt(position, Vector3.new(position.X, 0, 0))
	local folder = Instance.new("Folder")
	folder.Name = "Plot" .. index
	folder.Parent = world
	local plot = { index = index, cf = cf, folder = folder, slots = {}, pads = {}, pending = 0, lockedUntil = 0, shieldUntil = 0 }

	local function at(x, y, z)
		return cf * CFrame.new(x, y, z)
	end
	local wallColor = Color3.fromRGB(235, 225, 205)
	newPart({ Name = "Floor", Size = Vector3.new(40, 1, 40), CFrame = at(0, 0.5, 0), Color = Color3.fromRGB(190, 180, 165), Material = Enum.Material.WoodPlanks, Parent = folder })
	local backWall = newPart({ Name = "Wall", Size = Vector3.new(40, 8, 1), CFrame = at(0, 5, 19.5), Color = wallColor, Material = Enum.Material.Brick, Parent = folder })
	for _, x in { -19.5, 19.5 } do
		newPart({ Name = "Wall", Size = Vector3.new(1, 8, 40), CFrame = at(x, 5, 0), Color = wallColor, Material = Enum.Material.Brick, Parent = folder })
	end
	for _, x in { -12.5, 12.5 } do
		newPart({ Name = "Wall", Size = Vector3.new(15, 8, 1), CFrame = at(x, 5, -19.5), Color = wallColor, Material = Enum.Material.Brick, Parent = folder })
	end

	plot.barrier = newPart({
		Name = "LockBarrier",
		Size = Vector3.new(10, 8, 0.6),
		CFrame = at(0, 5, -19.5),
		Color = Color3.fromRGB(255, 50, 50),
		Material = Enum.Material.ForceField,
		Transparency = 1,
		CanCollide = false,
		Parent = folder,
	})
	plot.barrier.Touched:Connect(function(hit)
		onBarrierTouched(plot, hit)
	end)

	for i, spot in PAD_SPOTS do
		plot.pads[i] = newPart({
			Name = "Pad" .. i,
			Size = Vector3.new(6, 0.4, 6),
			CFrame = at(spot.X, 1.2, spot.Z),
			Color = Color3.fromRGB(120, 110, 100),
			Parent = folder,
		})
	end

	plot.collectPad = newPart({ Name = "CollectPad", Size = Vector3.new(6, 0.4, 6), CFrame = at(-12, 1.2, -12), Color = Color3.fromRGB(60, 220, 90), Material = Enum.Material.Neon, Parent = folder })
	plot.collectLabel = newLabel(newBillboard(plot.collectPad, 200, 60, 3), "COLLECT", Color3.fromRGB(120, 255, 140), nil, UDim2.new(1, 0, 1, 0))
	plot.collectPad.Touched:Connect(function(hit)
		onCollectTouched(plot, hit)
	end)

	plot.lockPad = newPart({ Name = "LockPad", Size = Vector3.new(6, 0.4, 6), CFrame = at(12, 1.2, -12), Color = Color3.fromRGB(230, 60, 60), Material = Enum.Material.Neon, Parent = folder })
	plot.lockLabel = newLabel(newBillboard(plot.lockPad, 200, 60, 3), "LOCK BASE", Color3.fromRGB(255, 140, 140), nil, UDim2.new(1, 0, 1, 0))
	plot.lockPad.Touched:Connect(function(hit)
		onLockTouched(plot, hit)
	end)

	local signGui = newBillboard(backWall, 400, 70, 7)
	signGui.MaxDistance = 150
	plot.signLabel = newLabel(signGui, "Empty Base", Color3.new(1, 1, 1), nil, UDim2.new(1, 0, 1, 0))
	plot.spawnCFrame = at(0, 4, -10)
	return plot
end

for index, position in PLOT_POSITIONS do
	plots[index] = buildPlot(index, position)
end

local function playerFromHit(hit)
	local model = hit:FindFirstAncestorOfClass("Model")
	if not model then
		return nil
	end
	local humanoid = model:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 then
		return nil
	end
	return Players:GetPlayerFromCharacter(model)
end

local function inPlot(plot, position)
	local localPos = plot.cf:PointToObjectSpace(position)
	return math.abs(localPos.X) < 20 and math.abs(localPos.Z) < 20 and localPos.Y < 25
end

---------------------------------------------------------------------------
-- Player money, income and slots
---------------------------------------------------------------------------
local function hasPass(player, key)
	local prof = profiles[player]
	return prof ~= nil and prof.passes[key] == true
end

local function slotCount(player)
	return BASE_SLOTS + (hasPass(player, "EXTRA_SLOTS") and EXTRA_SLOTS or 0)
end

local function incomeMultiplier(player)
	local prof = profiles[player]
	return (1 + 0.5 * prof.rebirths) * (hasPass(player, "VIP") and 2 or 1)
end

local function incomePerSecond(player)
	local prof = profiles[player]
	if not prof or not prof.plot then
		return 0
	end
	local total = 0
	for _, slot in prof.plot.slots do
		if not slot.carriedBy then
			total += slot.def.income
		end
	end
	return total * incomeMultiplier(player)
end

local function rebirthCost(player)
	return REBIRTH_BASE_COST * (profiles[player].rebirths + 1)
end

local function sync(player)
	local prof = profiles[player]
	if not prof then
		return
	end
	player:SetAttribute("Money", prof.money)
	player:SetAttribute("Income", incomePerSecond(player))
	player:SetAttribute("Rebirths", prof.rebirths)
	player:SetAttribute("RebirthCost", rebirthCost(player))
	player:SetAttribute("Slots", slotCount(player))
	if prof.plot then
		player:SetAttribute("ShieldLeft", math.max(0, math.floor(prof.plot.shieldUntil - os.clock())))
	end
	prof.moneyValue.Value = "$" .. fmt(prof.money)
	prof.rebirthValue.Value = prof.rebirths
end

local function freeSlot(player)
	local prof = profiles[player]
	if not prof or not prof.plot then
		return nil
	end
	for i = 1, slotCount(player) do
		if not prof.plot.slots[i] then
			return i
		end
	end
	return nil
end

local function refreshPads(plot)
	local count = plot.owner and slotCount(plot.owner) or BASE_SLOTS
	for i, pad in plot.pads do
		local open = i <= count
		pad.Color = open and Color3.fromRGB(120, 110, 100) or Color3.fromRGB(60, 55, 50)
		pad.Transparency = open and 0 or 0.5
	end
end

---------------------------------------------------------------------------
-- Critters in bases
---------------------------------------------------------------------------
local onStealPrompt, onSellPrompt -- defined below

local function addCritter(plot, slotIndex, def)
	local model, body = buildCritter(def, "+$" .. fmt(def.income) .. "/s")
	model.Parent = plot.folder
	local pad = plot.pads[slotIndex]
	model:PivotTo(pad.CFrame * CFrame.new(0, 0.2 + 1.5 * RARITIES[def.rarity].scale, 0))

	local ownerId = plot.owner and plot.owner.UserId or 0
	local steal = newPrompt(body, "Steal", "Steal", def.name, 1.2)
	steal:SetAttribute("OwnerId", ownerId)
	steal.Parent = body
	steal.Triggered:Connect(function(player)
		onStealPrompt(player, plot, slotIndex)
	end)
	local sell = newPrompt(body, "Sell", "Sell for $" .. fmt(def.price * SELL_RATE), def.name, 0.6)
	sell:SetAttribute("OwnerId", ownerId)
	sell.KeyboardKeyCode = Enum.KeyCode.F
	sell.Parent = body
	sell.Triggered:Connect(function(player)
		onSellPrompt(player, plot, slotIndex)
	end)

	plot.slots[slotIndex] = { def = def, model = model }
end

local function removeCritter(plot, slotIndex)
	local slot = plot.slots[slotIndex]
	if slot then
		slot.model:Destroy()
		plot.slots[slotIndex] = nil
	end
end

local function clearPlot(plot)
	for i in plot.slots do
		removeCritter(plot, i)
	end
	plot.pending = 0
end

local function giveCritter(player, def)
	local index = freeSlot(player)
	if not index then
		return false
	end
	addCritter(profiles[player].plot, index, def)
	sync(player)
	return true
end

---------------------------------------------------------------------------
-- The conveyor belt
---------------------------------------------------------------------------
local conveyorItems = {}
local luckBoostUntil = 0

local function luckyRainActive()
	return os.time() % LUCKY_RAIN_EVERY >= LUCKY_RAIN_EVERY - LUCKY_RAIN_LENGTH
end

local function currentLuck()
	local luck = 1
	if luckyRainActive() then
		luck *= LUCKY_RAIN_LUCK
	end
	if os.clock() < luckBoostUntil then
		luck *= 2
	end
	return luck
end

local function rollRarity()
	local luck = currentLuck()
	local total = 0
	local weights = {}
	for i, rarity in RARITIES do
		weights[i] = rarity.weight * (i >= LUCK_FROM_RARITY and luck or 1)
		total += weights[i]
	end
	local roll = math.random() * total
	for i, weight in weights do
		roll -= weight
		if roll <= 0 then
			return i
		end
	end
	return 1
end

local function onBuyPrompt(player, item)
	local prof = profiles[player]
	if item.sold or not prof or not prof.plot then
		return
	end
	if prof.money < item.def.price then
		notify(player, "Not enough money! You need $" .. fmt(item.def.price), Color3.fromRGB(255, 120, 120))
		return
	end
	local index = freeSlot(player)
	if not index then
		notify(player, "Your base is full! Sell a critter (F) first.", Color3.fromRGB(255, 120, 120))
		return
	end
	item.sold = true
	prof.money -= item.def.price
	item.model:Destroy()
	addCritter(prof.plot, index, item.def)
	sync(player)
	notify(player, "You got " .. item.def.name .. "!", RARITIES[item.def.rarity].color)
	if item.def.rarity >= 4 then
		announce(player.DisplayName .. " bought a " .. RARITIES[item.def.rarity].name:upper() .. " " .. item.def.name .. "!", RARITIES[item.def.rarity].color)
	end
end

local function spawnOnConveyor()
	local rarityIndex = rollRarity()
	local options = CRITTERS_BY_RARITY[rarityIndex]
	local def = options[math.random(1, #options)]
	local model, body = buildCritter(def, "$" .. fmt(def.price))
	local item = { def = def, model = model, x = -48, y = 1 + 1.5 * RARITIES[rarityIndex].scale }
	model:PivotTo(CFrame.new(item.x, item.y, 0) * CFrame.Angles(0, -math.pi / 2, 0))
	local prompt = newPrompt(body, "Buy", "Buy $" .. fmt(def.price), def.name, 0)
	prompt.Parent = body
	prompt.Triggered:Connect(function(player)
		onBuyPrompt(player, item)
	end)
	table.insert(conveyorItems, item)
	if rarityIndex >= 5 then
		announce("A " .. RARITIES[rarityIndex].name:upper() .. " " .. def.name .. " is on the belt!", RARITIES[rarityIndex].color)
	end
end

RunService.Heartbeat:Connect(function(dt)
	for i = #conveyorItems, 1, -1 do
		local item = conveyorItems[i]
		if item.sold then
			table.remove(conveyorItems, i)
		else
			item.x += CONVEYOR_SPEED * dt
			if item.x > 48 then
				item.model:Destroy()
				table.remove(conveyorItems, i)
			else
				item.model:PivotTo(CFrame.new(item.x, item.y, 0) * CFrame.Angles(0, -math.pi / 2, 0))
			end
		end
	end
end)

task.spawn(function()
	while true do
		spawnOnConveyor()
		task.wait(luckyRainActive() and 1.2 or 2.2)
	end
end)

---------------------------------------------------------------------------
-- Collect, lock and barrier
---------------------------------------------------------------------------
local touchCooldown = {}
local function cooledDown(key, seconds)
	local now = os.clock()
	if touchCooldown[key] and now - touchCooldown[key] < seconds then
		return false
	end
	touchCooldown[key] = now
	return true
end

onCollectTouched = function(plot, hit)
	local player = playerFromHit(hit)
	if not player or player ~= plot.owner or plot.pending < 1 then
		return
	end
	if not cooledDown(player.UserId .. "collect", 0.5) then
		return
	end
	local prof = profiles[player]
	local amount = math.floor(plot.pending)
	plot.pending -= amount
	prof.money += amount
	sync(player)
	notify(player, "+$" .. fmt(amount), Color3.fromRGB(120, 255, 140))
end

onLockTouched = function(plot, hit)
	local player = playerFromHit(hit)
	if not player or player ~= plot.owner then
		return
	end
	if not cooledDown(player.UserId .. "lock", 2) then
		return
	end
	local seconds = hasPass(player, "SUPER_LOCK") and LOCK_SECONDS * 2 or LOCK_SECONDS
	plot.lockedUntil = os.clock() + seconds
	notify(player, "Base locked for " .. seconds .. " seconds!", Color3.fromRGB(255, 150, 150))
end

local function isProtected(plot)
	local now = os.clock()
	return now < plot.lockedUntil or now < plot.shieldUntil
end

onBarrierTouched = function(plot, hit)
	local player = playerFromHit(hit)
	if not player or player == plot.owner or not isProtected(plot) then
		return
	end
	local character = player.Character
	if character then
		character:PivotTo(plot.cf * CFrame.new(0, 4, -27) * CFrame.Angles(0, math.pi, 0))
		if cooledDown(player.UserId .. "barrier", 2) then
			notify(player, "This base is locked!", Color3.fromRGB(255, 120, 120))
		end
	end
end

---------------------------------------------------------------------------
-- Stealing
---------------------------------------------------------------------------
local function setSpeed(player)
	local prof = profiles[player]
	local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
	if not prof or not humanoid then
		return
	end
	local fast = hasPass(player, "SPEED")
	if prof.carrying then
		humanoid.WalkSpeed = fast and FAST_CARRY_SPEED or CARRY_SPEED
	else
		humanoid.WalkSpeed = fast and FAST_SPEED or WALK_SPEED
	end
end

local function finishCarry(thief, success)
	local prof = profiles[thief]
	local carry = prof and prof.carrying
	if not carry then
		return
	end
	prof.carrying = nil
	if carry.visual then
		carry.visual:Destroy()
	end
	setSpeed(thief)

	local ownerPlot = carry.plot
	local slot = ownerPlot.slots[carry.slotIndex]
	local stillThere = slot ~= nil and slot.carriedBy == thief and ownerPlot.owner == carry.owner
	local owner = carry.owner

	if success then
		if stillThere then
			removeCritter(ownerPlot, carry.slotIndex)
		end
		if giveCritter(thief, carry.def) then
			notify(thief, "You stole " .. carry.def.name .. "!", Color3.fromRGB(120, 255, 140))
		else
			prof.money += carry.def.price * SELL_RATE
			notify(thief, "No room! Sold " .. carry.def.name .. " for $" .. fmt(carry.def.price * SELL_RATE), Color3.fromRGB(255, 220, 120))
		end
		if owner and owner.Parent then
			notify(owner, thief.DisplayName .. " stole your " .. carry.def.name .. "!", Color3.fromRGB(255, 100, 100))
			sync(owner)
		end
		sync(thief)
	elseif stillThere then
		slot.carriedBy = nil
		slot.model.Parent = ownerPlot.folder
		if owner and owner.Parent then
			sync(owner)
		end
	end
end

onStealPrompt = function(thief, plot, slotIndex)
	local prof = profiles[thief]
	local slot = plot.slots[slotIndex]
	if not prof or not prof.plot or plot.owner == thief or not slot or slot.carriedBy then
		return
	end
	if prof.carrying then
		notify(thief, "You are already carrying a critter!", Color3.fromRGB(255, 120, 120))
		return
	end
	if isProtected(plot) then
		notify(thief, "This base is protected right now!", Color3.fromRGB(255, 120, 120))
		return
	end
	if not freeSlot(thief) then
		notify(thief, "Your base is full! Sell a critter first.", Color3.fromRGB(255, 120, 120))
		return
	end
	local head = thief.Character and thief.Character:FindFirstChild("Head")
	if not head then
		return
	end

	slot.carriedBy = thief
	slot.model.Parent = nil

	local visual = buildCritter(slot.def, "STOLEN!")
	for _, descendant in visual:GetDescendants() do
		if descendant:IsA("BasePart") then
			descendant.Anchored = false
			descendant.Massless = true
			descendant.CanCollide = false
		end
	end
	visual:PivotTo(head.CFrame * CFrame.new(0, 3 * RARITIES[slot.def.rarity].scale, 0))
	for _, descendant in visual:GetDescendants() do
		if descendant:IsA("BasePart") and descendant ~= visual.PrimaryPart then
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = visual.PrimaryPart
			weld.Part1 = descendant
			weld.Parent = descendant
		end
	end
	local headWeld = Instance.new("WeldConstraint")
	headWeld.Part0 = head
	headWeld.Part1 = visual.PrimaryPart
	headWeld.Parent = visual.PrimaryPart
	visual.Parent = thief.Character

	prof.carrying = { plot = plot, slotIndex = slotIndex, def = slot.def, owner = plot.owner, visual = visual }
	setSpeed(thief)
	if plot.owner then
		sync(plot.owner)
		notify(plot.owner, "THIEF! " .. thief.DisplayName .. " grabbed your " .. slot.def.name .. "! Touch them to get it back!", Color3.fromRGB(255, 80, 80))
	end
	notify(thief, "Run back to your base! If the owner touches you, they get it back.", Color3.fromRGB(255, 230, 120))
end

onSellPrompt = function(player, plot, slotIndex)
	local slot = plot.slots[slotIndex]
	if plot.owner ~= player or not slot or slot.carriedBy then
		return
	end
	local prof = profiles[player]
	local amount = math.floor(slot.def.price * SELL_RATE)
	removeCritter(plot, slotIndex)
	prof.money += amount
	sync(player)
	notify(player, "Sold " .. slot.def.name .. " for $" .. fmt(amount), Color3.fromRGB(255, 220, 120))
end

-- Check carriers: reached home, or caught by the owner.
task.spawn(function()
	while true do
		task.wait(0.2)
		for thief, prof in profiles do
			local carry = prof.carrying
			if carry then
				local root = thief.Character and thief.Character:FindFirstChild("HumanoidRootPart")
				if not root then
					finishCarry(thief, false)
				elseif prof.plot and inPlot(prof.plot, root.Position) then
					finishCarry(thief, true)
				else
					local owner = carry.owner
					local ownerRoot = owner and owner.Parent and owner.Character and owner.Character:FindFirstChild("HumanoidRootPart")
					if ownerRoot and (ownerRoot.Position - root.Position).Magnitude < 7 then
						finishCarry(thief, false)
						notify(thief, "Caught! The critter went back home.", Color3.fromRGB(255, 120, 120))
						notify(owner, "You got your critter back!", Color3.fromRGB(120, 255, 140))
					end
				end
			end
		end
	end
end)

---------------------------------------------------------------------------
-- Saving
---------------------------------------------------------------------------
local store = DataStoreService:GetDataStore("CritterHeist_v1")

local function loadData(player)
	local ok, data = pcall(function()
		return store:GetAsync("p_" .. player.UserId)
	end)
	if not ok then
		warn("CritterHeist: could not load data (in Studio: Game Settings > Security > Enable Studio Access to API Services).", data)
	end
	if type(data) ~= "table" then
		data = {}
	end
	return {
		money = tonumber(data.money) or STARTING_MONEY,
		rebirths = tonumber(data.rebirths) or 0,
		critters = type(data.critters) == "table" and data.critters or {},
		purchases = type(data.purchases) == "table" and data.purchases or {},
	}, ok
end

local function saveProfile(player)
	local prof = profiles[player]
	if not prof or not prof.canSave then
		return
	end
	local critters = {}
	if prof.plot then
		for i = 1, #PAD_SPOTS do
			local slot = prof.plot.slots[i]
			if slot then
				table.insert(critters, slot.def.name)
			end
		end
	end
	local data = {
		money = prof.money,
		rebirths = prof.rebirths,
		critters = critters,
		purchases = prof.purchases,
	}
	local ok, err = pcall(function()
		store:SetAsync("p_" .. player.UserId, data)
	end)
	if not ok then
		warn("CritterHeist: save failed for", player.Name, err)
	end
end

---------------------------------------------------------------------------
-- Shop: game passes and developer products
---------------------------------------------------------------------------
local function grantPass(player, key)
	local prof = profiles[player]
	if not prof then
		return
	end
	prof.passes[key] = true
	player:SetAttribute("Pass_" .. key, true)
	if key == "EXTRA_SLOTS" and prof.plot then
		refreshPads(prof.plot)
	end
	if key == "SPEED" then
		setSpeed(player)
	end
	sync(player)
end

local PASS_BY_ID = {}
for key, id in GAME_PASSES do
	if id ~= 0 then
		PASS_BY_ID[id] = key
	end
end

MarketplaceService.PromptGamePassPurchaseFinished:Connect(function(player, passId, purchased)
	local key = PASS_BY_ID[passId]
	if purchased and key then
		grantPass(player, key)
		notify(player, "Thanks! " .. SHOP_TEXT[key][1] .. " is now active!", Color3.fromRGB(255, 230, 120))
		announce(player.DisplayName .. " got " .. SHOP_TEXT[key][1] .. "!", Color3.fromRGB(255, 230, 120))
	end
end)

local function moneyPack(player, seconds, minimum)
	local prof = profiles[player]
	local amount = math.max(minimum, math.floor(incomePerSecond(player) * seconds))
	prof.money += amount
	notify(player, "+$" .. fmt(amount) .. "! Thank you!", Color3.fromRGB(120, 255, 140))
end

local productHandlers = {}
local function onProduct(key, handler)
	if PRODUCTS[key] ~= 0 then
		productHandlers[PRODUCTS[key]] = handler
	end
end
onProduct("MONEY_SMALL", function(player)
	moneyPack(player, 5 * 60, 1000)
end)
onProduct("MONEY_MEDIUM", function(player)
	moneyPack(player, 30 * 60, 10000)
end)
onProduct("MONEY_LARGE", function(player)
	moneyPack(player, 3 * 60 * 60, 100000)
end)
onProduct("SHIELD", function(player, prof)
	if not prof.plot then
		error("player has no base")
	end
	prof.plot.shieldUntil = math.max(os.clock(), prof.plot.shieldUntil) + SHIELD_SECONDS
	notify(player, "Steal Shield is on for 15 minutes!", Color3.fromRGB(120, 200, 255))
end)
onProduct("SERVER_LUCK", function(player)
	luckBoostUntil = math.max(os.clock(), luckBoostUntil) + LUCK_BOOST_SECONDS
	announce(player.DisplayName .. " gave EVERYONE 2x Luck for 15 minutes!", Color3.fromRGB(120, 255, 140))
end)

MarketplaceService.ProcessReceipt = function(receipt)
	local player = Players:GetPlayerByUserId(receipt.PlayerId)
	local prof = player and profiles[player]
	if not prof then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	-- Never give the same purchase twice.
	if table.find(prof.purchases, receipt.PurchaseId) then
		return Enum.ProductPurchaseDecision.PurchaseGranted
	end
	local handler = productHandlers[receipt.ProductId]
	if not handler then
		warn("CritterHeist: unknown product id", receipt.ProductId)
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	local ok, err = pcall(handler, player, prof)
	if not ok then
		warn("CritterHeist: purchase failed", err)
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	table.insert(prof.purchases, receipt.PurchaseId)
	while #prof.purchases > 50 do
		table.remove(prof.purchases, 1)
	end
	sync(player)
	saveProfile(player)
	return Enum.ProductPurchaseDecision.PurchaseGranted
end

---------------------------------------------------------------------------
-- Rebirth
---------------------------------------------------------------------------
rebirthRemote.OnServerEvent:Connect(function(player)
	local prof = profiles[player]
	if not prof or not prof.plot or prof.carrying then
		return
	end
	if not cooledDown(player.UserId .. "rebirth", 2) then
		return
	end
	local cost = rebirthCost(player)
	if prof.money < cost then
		notify(player, "You need $" .. fmt(cost) .. " to rebirth.", Color3.fromRGB(255, 120, 120))
		return
	end
	prof.rebirths += 1
	prof.money = STARTING_MONEY
	clearPlot(prof.plot)
	sync(player)
	announce(player.DisplayName .. " REBIRTHED! (x" .. (1 + 0.5 * prof.rebirths) .. " money)", Color3.fromRGB(200, 140, 255))
end)

---------------------------------------------------------------------------
-- Players joining and leaving
---------------------------------------------------------------------------
local function onCharacter(player, character)
	character:WaitForChild("HumanoidRootPart")
	local humanoid = character:WaitForChild("Humanoid")
	task.wait()
	local prof = profiles[player]
	if prof and prof.plot then
		character:PivotTo(prof.plot.spawnCFrame)
	end
	setSpeed(player)
	humanoid.Died:Connect(function()
		finishCarry(player, false)
	end)
end

local function onPlayerAdded(player)
	local data, canSave = loadData(player)
	if not player.Parent then
		return
	end

	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	local moneyValue = Instance.new("StringValue")
	moneyValue.Name = "Money"
	moneyValue.Parent = stats
	local rebirthValue = Instance.new("IntValue")
	rebirthValue.Name = "Rebirths"
	rebirthValue.Parent = stats
	stats.Parent = player

	local prof = {
		money = data.money,
		rebirths = data.rebirths,
		purchases = data.purchases,
		passes = {},
		canSave = canSave,
		moneyValue = moneyValue,
		rebirthValue = rebirthValue,
	}
	profiles[player] = prof

	-- Game passes the player already owns
	for key, id in GAME_PASSES do
		if id ~= 0 then
			local ok, owns = pcall(MarketplaceService.UserOwnsGamePassAsync, MarketplaceService, player.UserId, id)
			if ok and owns then
				grantPass(player, key)
			end
		end
	end

	-- Some countries do not allow paying for things that change random odds.
	local ok, policy = pcall(PolicyService.GetPolicyInfoForPlayerAsync, PolicyService, player)
	player:SetAttribute("RandomItemsRestricted", ok and policy.ArePaidRandomItemsRestricted or not ok)

	for _, plot in plots do
		if not plot.owner then
			plot.owner = player
			prof.plot = plot
			plot.signLabel.Text = player.DisplayName .. "'s Base"
			refreshPads(plot)
			for _, name in data.critters do
				local def = CRITTER_BY_NAME[name]
				if def then
					giveCritter(player, def)
				end
			end
			break
		end
	end
	if not prof.plot then
		notify(player, "The server is full of bases - try another server!", Color3.fromRGB(255, 120, 120))
	end
	sync(player)

	player.CharacterAdded:Connect(function(character)
		onCharacter(player, character)
	end)
	if player.Character then
		task.spawn(onCharacter, player, player.Character)
	end
	task.delay(3, function()
		if player.Parent then
			notify(player, "Buy critters on the belt, collect money on the green pad, and steal from others!", Color3.fromRGB(255, 230, 120))
		end
	end)
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, player in Players:GetPlayers() do
	task.spawn(onPlayerAdded, player)
end

Players.PlayerRemoving:Connect(function(player)
	local prof = profiles[player]
	if not prof then
		return
	end
	finishCarry(player, false)
	saveProfile(player)
	if prof.plot then
		local plot = prof.plot
		clearPlot(plot)
		plot.owner = nil
		plot.lockedUntil = 0
		plot.shieldUntil = 0
		plot.signLabel.Text = "Empty Base"
		refreshPads(plot)
	end
	profiles[player] = nil
end)

game:BindToClose(function()
	for player in profiles do
		saveProfile(player)
	end
end)

---------------------------------------------------------------------------
-- Every second: income, signs, luck and events
---------------------------------------------------------------------------
local lastRainState = false
local saveTimer = 0
task.spawn(function()
	while true do
		task.wait(1)
		local now = os.clock()

		for player, prof in profiles do
			local plot = prof.plot
			if plot then
				plot.pending += incomePerSecond(player)
				plot.collectLabel.Text = "COLLECT $" .. fmt(plot.pending)
				if now < plot.shieldUntil then
					plot.lockLabel.Text = "SHIELD " .. math.ceil(plot.shieldUntil - now) .. "s"
				elseif now < plot.lockedUntil then
					plot.lockLabel.Text = "LOCKED " .. math.ceil(plot.lockedUntil - now) .. "s"
				else
					plot.lockLabel.Text = "LOCK BASE"
				end
				plot.barrier.Transparency = isProtected(plot) and 0.3 or 1
			end
			sync(player)
		end

		-- Luck and Lucky Rain (shown on the client)
		local raining = luckyRainActive()
		local cyclePos = os.time() % LUCKY_RAIN_EVERY
		shared:SetAttribute("Luck", currentLuck())
		shared:SetAttribute("BoostLeft", math.max(0, math.floor(luckBoostUntil - now)))
		shared:SetAttribute("RainActive", raining)
		shared:SetAttribute(
			"RainSeconds",
			raining and (LUCKY_RAIN_EVERY - cyclePos) or (LUCKY_RAIN_EVERY - LUCKY_RAIN_LENGTH - cyclePos)
		)
		if raining ~= lastRainState then
			lastRainState = raining
			if raining then
				announce("LUCKY RAIN! Rare critters 3x more often for 2 minutes!", Color3.fromRGB(120, 255, 200))
				conveyor.Material = Enum.Material.Neon
				conveyorTitle.Text = "LUCKY RAIN!"
			else
				conveyor.Material = Enum.Material.SmoothPlastic
				conveyor.Color = Color3.fromRGB(45, 45, 55)
				conveyorTitle.Text = "CRITTER BELT"
			end
		end
		if not raining and LUCKY_RAIN_EVERY - LUCKY_RAIN_LENGTH - cyclePos == 60 then
			announce("Lucky Rain starts in 1 minute!", Color3.fromRGB(120, 255, 200))
		end
		conveyorSub.Text = currentLuck() > 1 and ("Luck x" .. currentLuck() .. "!") or "Buy critters here!"

		saveTimer += 1
		if saveTimer >= 90 then
			saveTimer = 0
			for player in profiles do
				task.spawn(saveProfile, player)
			end
		end
	end
end)

-- Rainbow colors for Secret critters and the belt during Lucky Rain
task.spawn(function()
	while true do
		task.wait(0.1)
		local color = Color3.fromHSV((os.clock() * 0.25) % 1, 0.7, 1)
		for _, item in CollectionService:GetTagged("Rainbow") do
			item.Color = color
		end
		for _, item in CollectionService:GetTagged("RainbowText") do
			item.TextColor3 = color
		end
		if lastRainState then
			conveyor.Color = color
		end
	end
end)
