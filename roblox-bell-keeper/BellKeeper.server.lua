--[[
	Bell Keeper (שומר הפעמונים) - an original Roblox platformer.

	HOW TO USE: put this whole file in ONE Script inside ServerScriptService,
	then press Play. The script builds the whole level by itself.

	The game: run along a castle wall from left to right, jump over pits,
	ride swinging planks, jump over low arrows, stay down under high arrows,
	jump over rolling barrels and ring the bell at the end of every stage
	before your candle burns out. 3 lives. Ring all 3 bells to win.
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Debris = game:GetService("Debris")
local Lighting = game:GetService("Lighting")
local MarketplaceService = game:GetService("MarketplaceService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

---------------------------------------------------------------------------
-- SHOP: Developer Products. Create them in the Creator Dashboard
-- (Monetization > Developer Products), set the price there (e.g. 1 Robux)
-- and paste each ID here. 0 = not set up yet.
---------------------------------------------------------------------------
local PRODUCTS = {
	EXTRA_LIFE = 0, -- +1 life
	REFILL_CANDLE = 0, -- candle back to full time
	SKIP_STAGE = 0, -- jump to the next stage
}
local SHOP_TEXT = {
	EXTRA_LIFE = { "+1 Life", 1 },
	REFILL_CANDLE = { "Refill Candle", 2 },
	SKIP_STAGE = { "Skip Stage", 3 },
}

---------------------------------------------------------------------------
-- Settings (change these to tune the difficulty)
---------------------------------------------------------------------------
local LIVES = 3              -- lives before going back to stage 1
local CANDLE_SECONDS = 90    -- time to reach each bell
local WALL_Y = 40            -- height of the castle wall
local WIDTH = 6              -- width of the walkway
local ARROW_SPEED = 28       -- how fast arrows fly
local BARREL_SPEED = 20      -- how fast barrels roll
local SWING_LENGTH = 18      -- rope length of the swinging planks
local SWING_ANGLE = 28       -- how far the planks swing (degrees)

local COLORS = {
	stone = Color3.fromRGB(150, 140, 125),
	darkStone = Color3.fromRGB(100, 94, 85),
	wood = Color3.fromRGB(125, 82, 45),
	rope = Color3.fromRGB(195, 165, 115),
	gold = Color3.fromRGB(235, 185, 40),
	arrowLow = Color3.fromRGB(210, 45, 45),
	arrowHigh = Color3.fromRGB(240, 200, 60),
	barrel = Color3.fromRGB(95, 60, 30),
	water = Color3.fromRGB(35, 75, 135),
}

Players.RespawnTime = 1.5
Lighting.ClockTime = 17.6 -- sunset over the castle

-- Remove the template's baseplate and spawn points; this script makes its own.
local oldBaseplate = workspace:FindFirstChild("Baseplate")
if oldBaseplate then
	oldBaseplate:Destroy()
end
for _, child in workspace:GetChildren() do
	if child:IsA("SpawnLocation") then
		child:Destroy()
	end
end

local world = Instance.new("Folder")
world.Name = "BellKeeperWorld"
world.Parent = workspace

---------------------------------------------------------------------------
-- Helpers
---------------------------------------------------------------------------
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

-- Returns the living Humanoid and character that a touching part belongs to.
local function humanoidFrom(hit)
	local model = hit:FindFirstAncestorOfClass("Model")
	if not model then
		return nil
	end
	local humanoid = model:FindFirstChildOfClass("Humanoid")
	if humanoid and humanoid.Health > 0 then
		return humanoid, model
	end
	return nil
end

local function killFrom(hit)
	local humanoid = humanoidFrom(hit)
	if humanoid then
		humanoid.Health = 0
	end
end

local overlap = OverlapParams.new()
overlap.FilterType = Enum.RaycastFilterType.Exclude
overlap.FilterDescendantsInstances = { world }

---------------------------------------------------------------------------
-- Level builder. The level runs along +X; cursorX is where the next piece goes.
---------------------------------------------------------------------------
local cursorX = 0
local stageStarts = {}
local stageNames = {}
local onBellReached -- defined further down

local function beginStage(name)
	table.insert(stageNames, name)
	local index = #stageNames
	stageStarts[index] = Vector3.new(cursorX + 5, WALL_Y + 4, 0)
	return index
end

-- A solid piece of castle wall you can walk on.
local function floor(length)
	local startX = cursorX
	newPart({
		Name = "Wall",
		Size = Vector3.new(length, WALL_Y, WIDTH),
		Position = Vector3.new(startX + length / 2, WALL_Y / 2, 0),
		Color = COLORS.stone,
		Material = Enum.Material.Brick,
	})
	-- Battlements along the back edge (they do not block the walkway).
	for x = startX + 1.5, startX + length - 1.5, 4 do
		newPart({
			Name = "Battlement",
			Size = Vector3.new(2, 3, 1),
			Position = Vector3.new(x, WALL_Y + 1.5, -(WIDTH / 2 + 0.5)),
			Color = COLORS.darkStone,
			Material = Enum.Material.Brick,
		})
	end
	cursorX += length
	return startX
end

-- An empty gap: fall in and you land in the moat.
local function gap(length)
	local startX = cursorX
	cursorX += length
	return startX
end

-- A gap with a plank swinging over it on a rope.
local function swing(gapLength, delaySeconds)
	local startX = gap(gapLength)
	local centerX = startX + gapLength / 2
	local pivotY = WALL_Y + SWING_LENGTH
	local backZ = -(WIDTH / 2 + 1.5)

	-- Frame behind the wall that holds the rope.
	for _, x in { startX - 1, startX + gapLength + 1 } do
		newPart({
			Name = "SwingPost",
			Size = Vector3.new(1.5, pivotY + 1, 1.5),
			Position = Vector3.new(x, (pivotY + 1) / 2, backZ),
			Color = COLORS.wood,
			Material = Enum.Material.Wood,
		})
	end
	newPart({
		Name = "SwingBeam",
		Size = Vector3.new(gapLength + 3.5, 1.5, 1.5),
		Position = Vector3.new(centerX, pivotY, backZ),
		Color = COLORS.wood,
		Material = Enum.Material.Wood,
	})
	local crossbar = newPart({
		Name = "SwingCrossbar",
		Size = Vector3.new(1, 1, -backZ),
		Position = Vector3.new(centerX, pivotY, backZ / 2),
		Color = COLORS.wood,
		Material = Enum.Material.Wood,
	})

	local rope = newPart({
		Name = "Rope",
		Anchored = false,
		CanCollide = false,
		Size = Vector3.new(0.5, SWING_LENGTH, 0.5),
		Position = Vector3.new(centerX, pivotY - SWING_LENGTH / 2, 0),
		Color = COLORS.rope,
		Material = Enum.Material.Fabric,
	})
	local plank = newPart({
		Name = "SwingPlank",
		Anchored = false,
		Size = Vector3.new(6, 1, WIDTH),
		Position = Vector3.new(centerX, pivotY - SWING_LENGTH - 0.5, 0),
		Color = COLORS.wood,
		Material = Enum.Material.Wood,
	})

	local function attachment(parentPart, offset)
		local a = Instance.new("Attachment")
		a.Position = offset
		a.Axis = Vector3.new(0, 0, 1) -- hinges turn around the Z axis
		a.SecondaryAxis = Vector3.new(0, 1, 0)
		a.Parent = parentPart
		return a
	end

	-- Top hinge: a servo motor that swings the rope back and forth.
	local topHinge = Instance.new("HingeConstraint")
	topHinge.Attachment0 = attachment(crossbar, Vector3.new(0, 0, -crossbar.Position.Z))
	topHinge.Attachment1 = attachment(rope, Vector3.new(0, SWING_LENGTH / 2, 0))
	topHinge.ActuatorType = Enum.ActuatorType.Servo
	topHinge.ServoMaxTorque = 1e9
	topHinge.AngularSpeed = 0.6
	topHinge.Parent = rope

	-- Bottom hinge: free, so the plank can stay level while the rope swings.
	local plankAttachment = attachment(plank, Vector3.new(0, 0.5, 0))
	local bottomHinge = Instance.new("HingeConstraint")
	bottomHinge.Attachment0 = attachment(rope, Vector3.new(0, -SWING_LENGTH / 2, 0))
	bottomHinge.Attachment1 = plankAttachment
	bottomHinge.Parent = plank

	local keepLevel = Instance.new("AlignOrientation")
	keepLevel.Mode = Enum.OrientationAlignmentMode.OneAttachment
	keepLevel.Attachment0 = plankAttachment
	keepLevel.CFrame = CFrame.new()
	keepLevel.RigidityEnabled = true
	keepLevel.Parent = plank

	rope:SetNetworkOwner(nil)
	plank:SetNetworkOwner(nil)

	task.spawn(function()
		task.wait(delaySeconds or 0)
		local angle = SWING_ANGLE
		while topHinge.Parent do
			topHinge.TargetAngle = angle
			task.wait(2.2)
			angle = -angle
		end
	end)
end

-- One volley of arrows flying from fromX back toward toX (toward the player).
local function fireArrow(fromX, toX, y, color)
	local arrow = newPart({
		Name = "Arrows",
		Size = Vector3.new(3, 0.3, WIDTH),
		CFrame = CFrame.new(fromX, y, 0),
		Color = color,
		Material = Enum.Material.Neon,
		CanCollide = false,
		CanTouch = false,
	})
	local x = fromX
	local connection
	connection = RunService.Heartbeat:Connect(function(dt)
		x -= ARROW_SPEED * dt
		arrow.CFrame = CFrame.new(x, y, 0)
		for _, hit in workspace:GetPartsInPart(arrow, overlap) do
			killFrom(hit)
		end
		if x <= toX then
			connection:Disconnect()
			arrow:Destroy()
		end
	end)
end

-- A piece of wall with an archer tower at its far end.
-- pattern: list of "low" (jump over it) and "high" (do NOT jump) arrows.
local function arrowFloor(length, interval, pattern)
	local startX = floor(length)
	local endX = startX + length
	newPart({
		Name = "ArcherTower",
		Size = Vector3.new(5, WALL_Y + 16, 5),
		Position = Vector3.new(endX - 2.5, (WALL_Y + 16) / 2, -(WIDTH / 2 + 3)),
		Color = COLORS.darkStone,
		Material = Enum.Material.Brick,
	})
	task.spawn(function()
		local shot = 0
		while true do
			shot += 1
			local kind = pattern[(shot - 1) % #pattern + 1]
			if kind == "low" then
				fireArrow(endX, startX - 3, WALL_Y + 1.2, COLORS.arrowLow)
			else
				fireArrow(endX, startX - 3, WALL_Y + 6.8, COLORS.arrowHigh)
			end
			task.wait(interval)
		end
	end)
end

-- A piece of wall with barrels rolling toward the player.
local function barrelFloor(length, interval)
	local startX = floor(length)
	local endX = startX + length
	task.spawn(function()
		while true do
			local barrel = newPart({
				Name = "Barrel",
				Shape = Enum.PartType.Ball,
				Anchored = false,
				Size = Vector3.new(4, 4, 4),
				Position = Vector3.new(endX - 3, WALL_Y + 2.2, 0),
				Color = COLORS.barrel,
				Material = Enum.Material.Wood,
			})
			barrel:SetNetworkOwner(nil)
			barrel.AssemblyLinearVelocity = Vector3.new(-BARREL_SPEED, 0, 0)
			barrel.AssemblyAngularVelocity = Vector3.new(0, 0, BARREL_SPEED / 2)
			barrel.Touched:Connect(killFrom)
			Debris:AddItem(barrel, 10)
			task.wait(interval)
		end
	end)
end

local function ringBell(bell, pivot)
	task.spawn(function()
		for _, angle in { 30, -30, 22, -22, 12, -12, 0 } do
			local target = pivot * CFrame.Angles(0, 0, math.rad(angle)) * CFrame.new(0, -2.5, 0)
			local tween = TweenService:Create(bell, TweenInfo.new(0.18), { CFrame = target })
			tween:Play()
			tween.Completed:Wait()
		end
	end)
	bell.Color = Color3.new(1, 1, 1)
	TweenService:Create(bell, TweenInfo.new(1), { Color = COLORS.gold }):Play()
end

-- The end of a stage: a bell tower. Walk under the bell to ring it.
local function bellFloor(length, stageIndex)
	local startX = floor(length)
	local bellX = startX + length / 2
	for _, z in { -(WIDTH / 2 + 0.5), WIDTH / 2 + 0.5 } do
		newPart({
			Name = "BellPost",
			Size = Vector3.new(1, 13, 1),
			Position = Vector3.new(bellX, WALL_Y + 6.5, z),
			Color = COLORS.wood,
			Material = Enum.Material.Wood,
		})
	end
	newPart({
		Name = "BellBeam",
		Size = Vector3.new(1.2, 1.2, WIDTH + 2),
		Position = Vector3.new(bellX, WALL_Y + 13, 0),
		Color = COLORS.wood,
		Material = Enum.Material.Wood,
	})
	local pivot = CFrame.new(bellX, WALL_Y + 12.4, 0)
	local bell = newPart({
		Name = "Bell",
		Shape = Enum.PartType.Ball,
		Size = Vector3.new(4, 4, 4),
		CFrame = pivot * CFrame.new(0, -2.5, 0),
		Color = COLORS.gold,
		Material = Enum.Material.Metal,
		CanCollide = false,
	})
	local trigger = newPart({
		Name = "BellTrigger",
		Size = Vector3.new(2, 10, WIDTH),
		Position = Vector3.new(bellX, WALL_Y + 5, 0),
		Transparency = 1,
		CanCollide = false,
	})
	trigger.Touched:Connect(function(hit)
		local humanoid, character = humanoidFrom(hit)
		if not humanoid then
			return
		end
		local player = Players:GetPlayerFromCharacter(character)
		if player then
			onBellReached(player, stageIndex, bell, pivot)
		end
	end)
end

---------------------------------------------------------------------------
-- The level itself
---------------------------------------------------------------------------
-- Wall behind the start so nobody walks off backwards.
newPart({
	Name = "StartTower",
	Size = Vector3.new(4, WALL_Y + 14, WIDTH + 4),
	Position = Vector3.new(-2, (WALL_Y + 14) / 2, 0),
	Color = COLORS.darkStone,
	Material = Enum.Material.Brick,
})

local stage = beginStage("The Wall")
floor(30)
gap(8)
floor(14)
gap(10)
floor(14)
arrowFloor(36, 2.2, { "low" })
gap(8)
bellFloor(16, stage)

stage = beginStage("The Ropes")
floor(16)
swing(24, 0)
floor(12)
swing(24, 1.1)
floor(12)
arrowFloor(30, 2.4, { "low", "high" })
bellFloor(16, stage)

stage = beginStage("The Storm")
floor(16)
gap(8)
barrelFloor(50, 2.6)
gap(10)
floor(10)
swing(24, 0.5)
floor(10)
arrowFloor(36, 1.8, { "high", "low", "low" })
gap(9)
bellFloor(16, stage)

-- Tower at the very end.
newPart({
	Name = "EndTower",
	Size = Vector3.new(4, WALL_Y + 14, WIDTH + 4),
	Position = Vector3.new(cursorX + 2, (WALL_Y + 14) / 2, 0),
	Color = COLORS.darkStone,
	Material = Enum.Material.Brick,
})

-- The moat: touching the water costs a life.
local moat = newPart({
	Name = "Moat",
	Size = Vector3.new(cursorX + 400, 4, 400),
	Position = Vector3.new(cursorX / 2, 2, 0),
	Color = COLORS.water,
	Material = Enum.Material.Glass,
	Transparency = 0.15,
})
moat.Touched:Connect(killFrom)

local spawn = Instance.new("SpawnLocation")
spawn.Anchored = true
spawn.CanCollide = false
spawn.Transparency = 1
spawn.Duration = 0
spawn.Neutral = true
spawn.Size = Vector3.new(4, 0.2, 4)
spawn.Position = Vector3.new(5, WALL_Y + 0.1, 0)
spawn.Parent = world

---------------------------------------------------------------------------
-- Players: lives, stage, candle timer and the on-screen display
---------------------------------------------------------------------------
local state = {} -- [player] = { lives, stage, candle, alive, status, banner, stats }

local function updateHud(player)
	local st = state[player]
	if not st then
		return
	end
	st.status.Text = string.format(
		"Stage %d/%d   Lives: %d   Candle: %ds",
		st.stage,
		#stageNames,
		st.lives,
		math.max(st.candle, 0)
	)
	st.stats.Stage.Value = st.stage
end

local function showBanner(player, text, seconds)
	local st = state[player]
	if not st then
		return
	end
	local token = {}
	st.bannerToken = token
	st.banner.Text = text
	st.banner.Visible = true
	task.delay(seconds or 2.5, function()
		if st.bannerToken == token then
			st.banner.Visible = false
		end
	end)
end

local function makeLabel(parent, size, position)
	local label = Instance.new("TextLabel")
	label.Size = size
	label.Position = position
	label.BackgroundColor3 = Color3.fromRGB(20, 15, 10)
	label.BackgroundTransparency = 0.35
	label.TextColor3 = Color3.fromRGB(255, 235, 180)
	label.Font = Enum.Font.GothamBold
	label.TextScaled = true
	label.Parent = parent
	local corner = Instance.new("UICorner")
	corner.Parent = label
	return label
end

local function sendToStageStart(player)
	local st = state[player]
	local character = player.Character
	if st and character and character:FindFirstChild("HumanoidRootPart") then
		-- Face +X, the direction of the level.
		character:PivotTo(CFrame.new(stageStarts[st.stage]) * CFrame.Angles(0, -math.pi / 2, 0))
	end
end

local function onDied(player)
	local st = state[player]
	if not st or not st.alive then
		return
	end
	st.alive = false
	local reason = st.candle <= 0 and "The candle burned out! " or ""
	st.lives -= 1
	if st.lives <= 0 then
		st.lives = LIVES
		st.stage = 1
		showBanner(player, reason .. "Game over - back to stage 1", 3)
	else
		showBanner(player, reason .. "Ouch! Lives left: " .. st.lives, 2.5)
	end
	updateHud(player)
end

onBellReached = function(player, stageIndex, bell, pivot)
	local st = state[player]
	if not st or not st.alive or st.stage ~= stageIndex then
		return
	end
	ringBell(bell, pivot)
	if stageIndex >= #stageNames then
		st.stats.Wins.Value += 1
		st.stage = 1
		st.lives = LIVES
		st.candle = CANDLE_SECONDS
		showBanner(player, "You rang every bell! YOU WIN!", 4)
		task.delay(4, function()
			sendToStageStart(player)
		end)
	else
		st.stage = stageIndex + 1
		st.candle = CANDLE_SECONDS
		showBanner(player, "DONG! Stage " .. st.stage .. ": " .. stageNames[st.stage], 2.5)
	end
	updateHud(player)
end

local function onCharacter(player, character)
	local st = state[player]
	local humanoid = character:WaitForChild("Humanoid")
	character:WaitForChild("HumanoidRootPart")
	task.wait()
	st.candle = CANDLE_SECONDS
	st.alive = true
	sendToStageStart(player)
	updateHud(player)
	humanoid.Died:Connect(function()
		onDied(player)
	end)
end

local function onPlayerAdded(player)
	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	local stageValue = Instance.new("IntValue")
	stageValue.Name = "Stage"
	stageValue.Value = 1
	stageValue.Parent = stats
	local winsValue = Instance.new("IntValue")
	winsValue.Name = "Wins"
	winsValue.Parent = stats
	stats.Parent = player

	local gui = Instance.new("ScreenGui")
	gui.Name = "BellKeeperHud"
	gui.ResetOnSpawn = false
	local status = makeLabel(gui, UDim2.new(0, 460, 0, 38), UDim2.new(0.5, -230, 0, 8))
	local banner = makeLabel(gui, UDim2.new(0, 560, 0, 70), UDim2.new(0.5, -280, 0.3, 0))
	banner.Visible = false
	gui.Parent = player:WaitForChild("PlayerGui")

	state[player] = {
		lives = LIVES,
		stage = 1,
		candle = CANDLE_SECONDS,
		alive = false,
		status = status,
		banner = banner,
		stats = stats,
	}
	updateHud(player)
	showBanner(player, "Ring the bell at the end of each stage!", 4)

	player.CharacterAdded:Connect(function(character)
		onCharacter(player, character)
	end)
	if player.Character then
		task.spawn(onCharacter, player, player.Character)
	end
end

---------------------------------------------------------------------------
-- Shop: what each Developer Product does
---------------------------------------------------------------------------
local shopFolder = Instance.new("Folder")
shopFolder.Name = "BellKeeperShop"
for key, id in PRODUCTS do
	local value = Instance.new("IntValue")
	value.Name = key
	value.Value = id
	value:SetAttribute("Title", SHOP_TEXT[key][1])
	value:SetAttribute("Order", SHOP_TEXT[key][2])
	value.Parent = shopFolder
end
shopFolder.Parent = ReplicatedStorage

local productHandlers = {
	EXTRA_LIFE = function(player, st)
		st.lives += 1
		showBanner(player, "+1 Life! Thank you!", 2.5)
	end,
	REFILL_CANDLE = function(player, st)
		st.candle = CANDLE_SECONDS
		showBanner(player, "Candle refilled! Thank you!", 2.5)
	end,
	SKIP_STAGE = function(player, st)
		if st.stage >= #stageNames then
			st.stats.Wins.Value += 1
			st.stage = 1
			st.lives = LIVES
			showBanner(player, "Skipped to the end - YOU WIN! Thank you!", 4)
		else
			st.stage += 1
			showBanner(player, "Skipped to stage " .. st.stage .. ": " .. stageNames[st.stage], 2.5)
		end
		st.candle = CANDLE_SECONDS
		sendToStageStart(player)
	end,
}
local handlerById = {}
for key, id in PRODUCTS do
	if id ~= 0 then
		handlerById[id] = productHandlers[key]
	end
end
local grantedPurchases = {} -- never give the same purchase twice

MarketplaceService.ProcessReceipt = function(receipt)
	if grantedPurchases[receipt.PurchaseId] then
		return Enum.ProductPurchaseDecision.PurchaseGranted
	end
	local player = Players:GetPlayerByUserId(receipt.PlayerId)
	local st = player and state[player]
	local handler = handlerById[receipt.ProductId]
	if not st or not handler then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	local ok, err = pcall(handler, player, st)
	if not ok then
		warn("BellKeeper: purchase failed", err)
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	grantedPurchases[receipt.PurchaseId] = true
	updateHud(player)
	return Enum.ProductPurchaseDecision.PurchaseGranted
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, player in Players:GetPlayers() do
	task.spawn(onPlayerAdded, player)
end
Players.PlayerRemoving:Connect(function(player)
	state[player] = nil
end)

-- The candle: counts down once a second while you are alive.
task.spawn(function()
	while true do
		task.wait(1)
		for player, st in state do
			if st.alive then
				st.candle -= 1
				if st.candle <= 0 then
					local humanoid = player.Character and player.Character:FindFirstChildOfClass("Humanoid")
					if humanoid then
						humanoid.Health = 0
					end
				end
				updateHud(player)
			end
		end
	end
end)
